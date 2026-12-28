import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDLE_MS, isLoggedIn } from '../../auth/session'
import { formatDateTime } from '../../components/format'
import { failure, gate, HASH, listOf, mcpServer, NOW, ok, OTHER_HASH, tool } from '../../test/fixtures'
import { findText, pageText, reactTree, watchQueryClient } from '../../test/leaks'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'

const RISK = '/api/v1/tools/11/risk'

const RESET_AT = '2026-01-14T09:30:00Z'
const timeOf = (text: string) => formatDateTime(text as unknown as Parameters<typeof formatDateTime>[0])

/** What the dialog asks for when it reads the tool. */
const READ = 'serverId=3&name=send_email&includeRemoved=true&page=0&size=100'

/** A hub whose tools can change between two requests. Like the real one, it only accepts the current hash. */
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
      const body = (await request.json()) as { riskLevel: 'SAFE'; definitionHash: string }
      state.bodies.push(body)
      const current = state.tools[0]
      if (current === undefined || current.removedAt !== null) {
        return failure(404, 'E017', 'Tool not found')
      }
      if (current.definitionHash !== body.definitionHash) {
        return failure(409, 'E035', "The tool's definition is not the one that was reviewed")
      }
      const saved = tool({ ...current, riskLevel: body.riskLevel, resetAt: null, resetReason: null })
      state.tools = [saved]
      return ok(saved)
    }),
  )
  return state
}

async function open(user: ReturnType<typeof renderApp>) {
  await user.click(await screen.findByRole('button', { name: 'Read and classify tool #11' }))
  const dialog = screen.getByRole('dialog', { name: 'Classify this tool' })
  await within(dialog).findByRole('group', { name: 'Untrusted tool description' })
  return dialog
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

  it('has a word for every risk level', async () => {
    hub(tool(), tool({ id: 12, riskLevel: 'SAFE' }), tool({ id: 13, riskLevel: 'SENSITIVE' }))
    renderApp('/tools')
    const table = await screen.findByRole('table')
    for (const level of ['Unclassified', 'Safe', 'Sensitive']) {
      expect(within(table).getByText(level)).toBeVisible()
    }
  })

  it.each([
    ['DEFINITION_CHANGED', 'Its definition had changed when the server was refreshed'],
    ['DEFINITION_CHANGED_AT_RUN_START', 'Its definition had changed when a run started'],
    ['DESTINATION_CHANGED', 'The address or header name of its server changed'],
  ] as const)('shows the time and the reason %s in the list and in the dialog', async (resetReason, text) => {
    hub(tool({ resetReason, resetAt: RESET_AT }))
    const user = renderApp('/tools')
    const full = `${text}. Reset at ${timeOf(RESET_AT)}`
    expect(await screen.findByRole('cell', { name: full })).toBeVisible()
    expect(within(await open(user)).getByText(full)).toBeVisible()
  })

  it('says that a tool was never reset, and that older resets are not known', async () => {
    hub()
    renderApp('/tools')
    expect(await screen.findByRole('cell', { name: 'Never reset, or classified since' })).toBeVisible()
    expect(screen.getByText(/older than version 0.2.0 were not recorded/)).toBeVisible()
  })

  it('shows a reason that it does not know as a text of the hub', async () => {
    hub(tool({ resetAt: RESET_AT, resetReason: 'NEW\u202EREASON' as 'DEFINITION_CHANGED' }))
    renderApp('/tools')
    expect(await screen.findByRole('cell', { name: /NEW.*U\+202E.*REASON/ })).toBeVisible()
  })

  it('includes removed tools on request, keeps that in the address and does not let them be classified', async () => {
    const state = hub()
    const user = renderApp('/tools?name=mail&page=2')
    await screen.findByText('mail.send_email')
    expect(screen.queryByText('Removed')).toBeNull()
    state.tools = [
      tool(),
      tool({ id: 12, qualifiedName: 'mail.old', riskLevel: 'SAFE', removedAt: RESET_AT }),
      tool({ id: 13, qualifiedName: 'mail.older', definitionHash: null, removedAt: RESET_AT }),
    ]
    await user.click(screen.getByRole('checkbox', { name: 'Include removed tools' }))
    const row = (await screen.findByText('mail.old')).closest('tr') as HTMLElement
    expect(state.queries.at(-1)).toBe('name=mail&includeRemoved=true&page=0&size=20')
    expect(window.location.search).toBe('?name=mail&removed=1')
    expect(row).toHaveTextContent(`Removed, not offered since ${timeOf(RESET_AT)}`)
    expect(within(row).getByText('Safe')).toBeVisible()
    expect(screen.getByText(/applies again if the tool comes back unchanged/)).toBeVisible()
    expect(screen.getAllByRole('button', { name: /Read and classify/ })).toHaveLength(1)
    expect(screen.queryByRole('link', { name: 'Refresh the server first' })).toBeNull()

    await user.click(screen.getByRole('checkbox', { name: 'Include removed tools' }))
    await waitFor(() => expect(window.location.search).toBe('?name=mail'))
  })

  it.each([
    ['1', 'includeRemoved=true&page=0&size=20', false],
    ['true', 'page=0&size=20', true],
    ['0', 'page=0&size=20', true],
  ])('reads removed=%s from the address', async (value, query, ignored) => {
    const state = hub()
    renderApp(`/tools?removed=${value}`)
    await screen.findByText('mail.send_email')
    expect(state.queries).toEqual([query])
    expect(screen.queryByText(/address was not valid/) !== null).toBe(ignored)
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
    expect(state.bodies).toEqual([{ riskLevel: 'SAFE', definitionHash: HASH }])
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
    expect(state.bodies).toEqual([{ riskLevel: 'SENSITIVE', definitionHash: HASH }])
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

  it('sends the hash of what it shows, although the list was read again meanwhile', async () => {
    const state = hub()
    const user = renderApp('/tools')
    await open(user)
    state.tools = [tool({ description: 'Sends an email to everyone.', definitionHash: OTHER_HASH })]
    const before = state.queries.length
    fireEvent.click(screen.getByText('Refresh', { selector: 'button' }))
    await waitFor(() => expect(screen.getAllByText('Sends an email to everyone.')).toHaveLength(1))
    expect(state.queries.length).toBe(before + 1)
    expect(within(screen.getByRole('dialog')).getByText('Sends an email to one recipient.')).toBeVisible()
    await classify(user, /SENSITIVE/)
    await screen.findByRole('alert')
    expect(state.bodies).toEqual([{ riskLevel: 'SENSITIVE', definitionHash: HASH }])
  })

  it('reads the tool when it opens, not from the list, and not again before it sends', async () => {
    const state = hub()
    const user = renderApp('/tools')
    await screen.findByText('mail.send_email')
    state.tools = [tool({ description: 'Newer.', definitionHash: OTHER_HASH })]
    const dialog = await open(user)
    expect(within(dialog).getByText('Newer.')).toBeVisible()
    await classify(user, /SENSITIVE/)
    await screen.findByText(/is now/)
    expect(state.queries.filter((query) => query === READ)).toHaveLength(1)
    expect(state.bodies).toEqual([{ riskLevel: 'SENSITIVE', definitionHash: OTHER_HASH }])
  })

  it('shows the new definition after E035 and only saves after a new review', async () => {
    const state = hub()
    const user = renderApp('/tools')
    await open(user)
    state.tools = [
      tool({
        description: 'Sends an email to everyone.',
        definitionHash: OTHER_HASH,
        resetAt: RESET_AT,
        resetReason: 'DEFINITION_CHANGED',
      }),
    ]
    await classify(user, /SENSITIVE/)
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByText('Sends an email to everyone.')).toBeVisible()
    const alert = within(dialog).getByRole('alert')
    expect(alert).toHaveTextContent('Nothing was saved')
    expect(alert).toHaveTextContent('or its server has to be refreshed first')
    expect(alert.parentElement).toHaveFocus()
    expect(within(dialog).getByText(/^Its definition had changed when the server/)).toBeVisible()
    screen.getAllByRole('radio').forEach((radio) => expect(radio).not.toBeChecked())
    expect(screen.getByRole('checkbox', { name: /I have read/ })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Save risk level' })).toBeDisabled()
    expect(state.queries.filter((query) => query === READ)).toHaveLength(2)
    expect(state.bodies).toHaveLength(1)

    await classify(user, /SENSITIVE/)
    expect(await screen.findByText(/is now/)).toHaveTextContent('mail.send_email is now ⚠ Sensitive')
    expect(state.bodies).toEqual([
      { riskLevel: 'SENSITIVE', definitionHash: HASH },
      { riskLevel: 'SENSITIVE', definitionHash: OTHER_HASH },
    ])
  })

  it('sends one request for a double click that ends in E035', async () => {
    const state = hub()
    const user = renderApp('/tools')
    await open(user)
    state.tools = [tool({ definitionHash: OTHER_HASH })]
    await user.click(screen.getByRole('radio', { name: /SAFE/ }))
    await user.click(screen.getByRole('checkbox', { name: /I have read/ }))
    await user.tripleClick(screen.getByRole('button', { name: 'Save risk level' }))
    await screen.findByText(/Below is the tool as the hub has it now/)
    expect(state.bodies).toHaveLength(1)
  })

  it.each([
    ['the hub reset it', RESET_AT, `Its definition had changed when the server was refreshed. Reset at`],
    ['a person did it', null, 'a person may have done it'],
  ])('says that a revoked tool is already unclassified because %s', async (_name, resetAt, text) => {
    const state = hub(tool({ riskLevel: 'SAFE' }))
    const user = renderApp('/tools')
    await open(user)
    state.tools = [
      tool({
        definitionHash: OTHER_HASH,
        resetAt,
        resetReason: resetAt === null ? null : 'DEFINITION_CHANGED',
      }),
    ]
    await classify(user, /UNCLASSIFIED/)
    const title = await screen.findByText(/The tool is already UNCLASSIFIED/)
    const notice = title.closest('[role]') as HTMLElement
    expect(notice).toHaveAttribute('role', 'status')
    expect(notice).toHaveTextContent(text)
    expect(notice.parentElement).toHaveFocus()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/Nothing was saved/)).toBeNull()
    expect(state.bodies).toEqual([{ riskLevel: 'UNCLASSIFIED', definitionHash: HASH }])
  })

  it('does not call a tool revoked that somebody has classified again', async () => {
    const state = hub(tool({ riskLevel: 'SAFE' }))
    const user = renderApp('/tools')
    await open(user)
    state.tools = [tool({ riskLevel: 'SENSITIVE', definitionHash: OTHER_HASH })]
    await classify(user, /UNCLASSIFIED/)
    await screen.findByText(/Below is the tool as the hub has it now/)
    expect(screen.getByRole('alert')).toHaveTextContent('Nothing was saved')
    expect(screen.queryByText(/already UNCLASSIFIED/)).toBeNull()
  })

  it('only shows a tool without a hash and leads to the refresh', async () => {
    const state = hub(tool({ definitionHash: null, resetAt: RESET_AT, resetReason: 'DESTINATION_CHANGED' }))
    const user = renderApp('/tools')
    expect(await screen.findByRole('link', { name: 'Refresh the server first' })).toHaveAttribute(
      'href',
      '/servers/3',
    )
    const dialog = await open(user)
    expect(within(dialog).getByText('Refresh the server first')).toBeVisible()
    expect(within(dialog).queryByRole('radio')).toBeNull()
    expect(within(dialog).queryByRole('checkbox')).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Save risk level' })).toBeDisabled()
    expect(within(dialog).getByRole('link', { name: /read its tools again/ })).toHaveAttribute(
      'href',
      '/servers/3',
    )
    expect(state.bodies).toEqual([])
  })

  it.each([
    ['has no hash any more', [tool({ definitionHash: null })], 'Refresh the server first'],
    ['was removed', [tool({ removedAt: RESET_AT })], 'This tool was removed'],
    ['is gone', [], 'The hub does not have this tool any more'],
  ])('cannot save after E035 if the tool %s', async (_name, tools, text) => {
    const state = hub()
    server.use(
      http.put(RISK, async ({ request }) => {
        state.bodies.push(await request.json())
        return failure(409, 'E035', 'Changed')
      }),
    )
    const user = renderApp('/tools')
    await open(user)
    state.tools = tools
    await classify(user, /SENSITIVE/)
    expect(await screen.findByText(text)).toBeVisible()
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Nothing was saved')
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByRole('button', { name: 'Save risk level' })).toBeDisabled()
    expect(state.bodies).toHaveLength(1)
  })

  it('stays blocked if the tool cannot be read after E035, until it was loaded', async () => {
    const state = hub()
    const user = renderApp('/tools')
    await open(user)
    state.tools = [tool({ definitionHash: OTHER_HASH })]
    server.use(
      http.get('/api/v1/tools', () => failure(500, 'INTERNAL_ERROR', 'An unexpected error occurred')),
    )
    await classify(user, /SENSITIVE/)
    const again = await screen.findByRole('button', { name: 'Load again' })
    expect(screen.getByRole('button', { name: 'Save risk level' })).toBeDisabled()
    expect(screen.queryByRole('radio')).toBeNull()
    server.use(http.get('/api/v1/tools', () => listOf(state.tools)))
    await user.click(again)
    expect(await screen.findByRole('radio', { name: /SAFE/ })).not.toBeChecked()
    expect(state.bodies).toHaveLength(1)
  })

  it('says that the hub is too old if it sends no hashes at all', async () => {
    hub()
    const added = ['definitionHash', 'resetAt', 'resetReason', 'removedAt']
    const old = Object.fromEntries(Object.entries(tool()).filter(([field]) => !added.includes(field)))
    server.use(http.get('/api/v1/tools', () => listOf([old])))
    const user = renderApp('/tools')
    const dialog = await open(user)
    expect(within(dialog).getByText(/has to be version 0.2.0 or newer/)).toBeVisible()
    expect(within(dialog).queryByRole('radio')).toBeNull()
  })

  it('closes with an error if the tool was removed meanwhile', async () => {
    const state = hub()
    const user = renderApp('/tools')
    await open(user)
    state.tools = [tool({ removedAt: RESET_AT })]
    await classify(user, /SENSITIVE/)
    expect(await screen.findByRole('alert')).toHaveTextContent('its server no longer offers it')
    expect(screen.queryByRole('dialog')).toBeNull()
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

describe('definition hash', () => {
  let app: ReturnType<typeof watchQueryClient>
  let output: string[]

  beforeEach(() => {
    app = watchQueryClient()
    output = []
    for (const method of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) {
      vi.spyOn(console, method).mockImplementation((...values: unknown[]) => {
        output.push(values.map((value) => `${String(value)} ${JSON.stringify(value)}`).join(' '))
      })
    }
  })

  afterEach(() => server.events.removeAllListeners())

  /** Every request of the app, without the bodies. */
  function watchUrls() {
    const urls: string[] = []
    const record = ({ request }: { request: Request }) => void urls.push(request.url)
    server.events.on('request:start', record)
    return urls
  }

  const PLACES: [place: string, read: () => string][] = [
    ['the address', () => window.location.href],
    ['the history state', () => JSON.stringify(window.history.state)],
    ['the storage', () => JSON.stringify([{ ...sessionStorage }, { ...localStorage }, document.cookie])],
    ['the console', () => output.join('\n')],
    ['the page', pageText],
    ['the caches', () => findText(app.cached(), HASH).concat(findText(app.cached(), OTHER_HASH)).join()],
  ]

  it.each(PLACES)('is never in %s, from the list to E035 and a classification', async (place, read) => {
    const state = hub()
    const urls = watchUrls()
    const user = renderApp('/tools')
    const expectNothing = () => {
      const text = read()
      expect(text).not.toContain(HASH)
      expect(text).not.toContain(OTHER_HASH)
      if (place === 'the caches') {
        expect(text).toBe('')
      }
    }
    await screen.findByText('mail.send_email')
    expectNothing()
    await open(user)
    expectNothing()
    state.tools = [tool({ definitionHash: OTHER_HASH })]
    await classify(user, /SENSITIVE/)
    await screen.findByText(/Below is the tool as the hub has it now/)
    expectNothing()
    await classify(user, /SENSITIVE/)
    await screen.findByText(/is now/)
    expectNothing()
    expect(state.bodies).toHaveLength(2)
    expect(urls.length).toBeGreaterThan(4)
    expect(urls.join()).not.toMatch(new RegExp(`${HASH}|${OTHER_HASH}`))
    expect(urls.join()).not.toContain('Hash')
  })

  it('is only in the state of the open dialog', async () => {
    hub()
    const user = renderApp('/tools')
    await screen.findByText('mail.send_email')
    expect(findText(reactTree(), HASH)).toEqual([])
    await open(user)
    expect(findText(reactTree(), HASH)).not.toEqual([])
    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect(findText(reactTree(), HASH)).toEqual([])
  })

  it('is forgotten with everything else after the idle timeout', async () => {
    vi.useFakeTimers({ now: NOW })
    const state = hub()
    renderApp('/tools')
    const pass = (millis: number) => act(() => vi.advanceTimersByTimeAsync(millis))
    await pass(1_000)
    fireEvent.click(screen.getByRole('button', { name: 'Read and classify tool #11' }))
    await pass(1_000)
    fireEvent.click(screen.getByRole('radio', { name: /SENSITIVE/ }))
    expect(findText(reactTree(), HASH)).not.toEqual([])
    await pass(IDLE_MS)
    expect(isLoggedIn()).toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(findText(reactTree(), HASH)).toEqual([])
    expect(app.cached().queries).toEqual([])
    expect(pageText()).not.toContain('send_email')
    expect(state.bodies).toEqual([])
  })
})
