import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { failure, gate, listOf, mcpServer, ok, tool } from '../../test/fixtures'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'

const RISK = '/api/v1/tools/11/risk'

/** A hub whose tools can change between two requests. */
function hub(...tools: ReturnType<typeof tool>[]) {
  const state = {
    tools: tools.length > 0 ? tools : [tool()],
    queries: [] as string[],
    bodies: [] as unknown[],
  }
  server.use(
    http.get('/api/v1/mcp-servers', () => listOf([mcpServer(), mcpServer({ id: 4, name: 'Calculator' })])),
    http.get('/api/v1/tools', ({ request }) => {
      state.queries.push(new URL(request.url).searchParams.toString())
      return listOf(state.tools)
    }),
    http.put(RISK, async ({ request }) => {
      const body = (await request.json()) as { riskLevel: 'SAFE' }
      state.bodies.push(body)
      state.tools = [tool(body)]
      return ok(tool(body))
    }),
  )
  return state
}

async function open(user: ReturnType<typeof renderApp>) {
  await user.click(await screen.findByRole('button', { name: 'Read and classify tool #11' }))
  return screen.getByRole('dialog', { name: 'Classify this tool' })
}

async function classify(user: ReturnType<typeof renderApp>, level: RegExp) {
  await user.click(screen.getByRole('radio', { name: level }))
  await user.click(screen.getByRole('checkbox', { name: /I have read/ }))
  await user.click(screen.getByRole('button', { name: 'Save risk level' }))
}

describe('tool catalog', () => {
  it('filters by server and name and keeps that in the address', async () => {
    const state = hub()
    const user = renderApp('/tools')
    await screen.findByText('mail.send_email')
    expect(state.queries).toEqual(['page=0&size=20'])
    await user.selectOptions(
      screen.getByLabelText('Server'),
      await screen.findByRole('option', { name: 'Mail server' }),
    )
    await waitFor(() => expect(state.queries.at(-1)).toBe('serverId=3&page=0&size=20'))
    await user.type(screen.getByLabelText('Tool name contains'), 'a&b=c{Enter}')
    await waitFor(() => expect(state.queries.at(-1)).toBe('serverId=3&name=a%26b%3Dc&page=0&size=20'))
    expect(window.location.search).toBe('?server=3&name=a%26b%3Dc')
  })

  it('reads the filters from the address and ignores what is not valid', async () => {
    const state = hub()
    renderApp(`/tools?server=3x&name=${'n'.repeat(256)}`)
    await screen.findByText('mail.send_email')
    expect(state.queries).toEqual(['page=0&size=20'])
    expect(screen.getByText(/address was not valid/)).toBeVisible()
  })

  it('has a word for every risk level and does not claim to know why a tool is unclassified', async () => {
    hub(tool(), tool({ id: 12, riskLevel: 'SAFE' }), tool({ id: 13, riskLevel: 'SENSITIVE' }))
    renderApp('/tools')
    const table = await screen.findByRole('table')
    for (const level of ['Unclassified', 'Safe', 'Sensitive']) {
      expect(within(table).getByText(level)).toBeVisible()
    }
    expect(screen.getByText(/The hub does not say which/)).toBeVisible()
    expect(screen.getByText(/no longer offers are not in this list/)).toBeVisible()
  })
})

describe('classify dialog', () => {
  it('shows what is decided about, chooses nothing and starts on "Go back"', async () => {
    hub()
    const user = renderApp('/tools')
    const dialog = await open(user)
    expect(await within(dialog).findByText('Mail server')).toBeVisible()
    expect(within(dialog).getByText('mail.send_email')).toBeVisible()
    expect(within(dialog).getByRole('group', { name: 'Untrusted tool description' })).toHaveTextContent(
      'Sends an email to one recipient.',
    )
    expect(within(dialog).getByRole('group', { name: 'Untrusted input schema' }).textContent).toContain(
      '"properties": {\n    "to": {',
    )
    expect(within(dialog).getByText(/use it without asking anyone/)).toBeVisible()
    expect(within(dialog).getByText(/waits until a person approves it/)).toBeVisible()
    expect(within(dialog).queryByText(/whole description/)).toBeNull()
    screen.getAllByRole('radio').forEach((radio) => expect(radio).not.toBeChecked())
    expect(within(dialog).getByRole('button', { name: 'Go back' })).toHaveFocus()
  })

  it('needs both a level and the confirmation, and saves once', async () => {
    const state = hub()
    const answer = gate()
    server.use(
      http.put(RISK, async ({ request }) => {
        state.bodies.push(await request.json())
        await answer.opened
        return ok(tool({ riskLevel: 'SAFE' }))
      }),
    )
    const user = renderApp('/tools')
    await open(user)
    const save = screen.getByRole('button', { name: 'Save risk level' })
    expect(save).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: /SAFE/ }))
    expect(save).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /I have read/ }))
    expect(save).toBeEnabled()
    await user.dblClick(save)
    answer.open()
    expect(await screen.findByText(/is now/)).toHaveTextContent('mail.send_email is now ✓ Safe')
    expect(state.bodies).toEqual([{ riskLevel: 'SAFE' }])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('forgets the confirmation when it is closed and opened again', async () => {
    const state = hub()
    const user = renderApp('/tools')
    await open(user)
    await user.click(screen.getByRole('radio', { name: /SENSITIVE/ }))
    await user.click(screen.getByRole('checkbox', { name: /I have read/ }))
    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await open(user)
    expect(screen.getByRole('checkbox', { name: /I have read/ })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: /SENSITIVE/ })).not.toBeChecked()
    expect(state.bodies).toEqual([])
  })

  it('closes with the Escape key and works without a mouse', async () => {
    const state = hub()
    const user = renderApp('/tools')
    const dialog = await open(user)
    // What a browser does with the Escape key. jsdom has no modal dialogs.
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await open(user)
    screen.getByRole('radio', { name: /SENSITIVE/ }).focus()
    await user.keyboard(' ')
    await user.tab()
    expect(screen.getByRole('checkbox', { name: /I have read/ })).toHaveFocus()
    await user.keyboard(' ')
    await user.tab()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Save risk level' })).toHaveFocus()
    await user.keyboard('{Enter}')
    await screen.findByText(/is now/)
    expect(screen.getByText(/is now/).parentElement).toHaveFocus()
    expect(state.bodies).toEqual([{ riskLevel: 'SENSITIVE' }])
  })

  it('warns of a description that was cut, and of what UNCLASSIFIED does', async () => {
    hub(tool({ descriptionTruncated: true, riskLevel: 'SAFE' }))
    const user = renderApp('/tools')
    const dialog = await open(user)
    expect(within(dialog).getByText(/do not see the whole description/)).toBeVisible()
    expect(
      within(dialog).getByRole('radio', { name: /UNCLASSIFIED.*All agents that have it lose it/ }),
    ).toBeVisible()
    expect(within(dialog).queryByRole('radio', { name: /^SAFE/ })).toBeNull()
  })

  it.each([
    ['description', { description: 'Sends an email to everyone.' }],
    ['schema', { inputSchema: { type: 'object' } }],
    ['title', { title: 'Other' }],
    ['risk level', { riskLevel: 'SAFE' as const }],
  ])('saves nothing if the %s changed while somebody was reading', async (_name, change) => {
    const state = hub()
    const user = renderApp('/tools')
    await open(user)
    state.tools = [tool(change)]
    await classify(user, /SENSITIVE/)
    expect(await screen.findByRole('alert')).toHaveTextContent('changed while you were reading it')
    expect(state.queries).toContain('serverId=3&name=send_email&page=0&size=100')
    expect(state.bodies).toEqual([])
  })

  it('saves nothing if the tool is gone or cannot be read again', async () => {
    const state = hub()
    const user = renderApp('/tools')
    await open(user)
    state.tools = []
    await classify(user, /SENSITIVE/)
    expect(await screen.findByRole('alert')).toHaveTextContent('may also be gone')
    state.tools = [tool()]
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    await open(user)
    server.use(
      http.get('/api/v1/tools', () => failure(500, 'INTERNAL_ERROR', 'An unexpected error occurred')),
    )
    await classify(user, /SENSITIVE/)
    await waitFor(() => expect(screen.getByText('The classification was not confirmed')).toBeInTheDocument())
    expect(state.bodies).toEqual([])
  })

  it('does not repeat a classification whose answer got lost', async () => {
    hub()
    let calls = 0
    server.use(
      http.put(RISK, () => {
        calls++
        return HttpResponse.error()
      }),
    )
    const user = renderApp('/tools')
    await open(user)
    await classify(user, /SENSITIVE/)
    expect(await screen.findByRole('alert')).toHaveTextContent('Look at the risk level below')
    expect(calls).toBe(1)
  })
})
