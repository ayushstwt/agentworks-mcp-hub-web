import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { agent, failure, gate, limits, listOf, mcpServer, ok, tool } from '../../test/fixtures'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'

const PATH = '/api/v1/agents'
const ONE = `${PATH}/1`

type User = ReturnType<typeof renderApp>

const ADD = tool({ id: 10, name: 'add', qualifiedName: 'mail.add', riskLevel: 'SAFE' })
const MAIL = tool({ riskLevel: 'SENSITIVE' })
const NEW = tool({ id: 12, name: 'drop all', qualifiedName: 'mail.drop all' })

function hub(stored = agent(), tools = [ADD, MAIL, NEW]) {
  const bodies: unknown[] = []
  const state = { stored, bodies }
  const record = async ({ request }: { request: Request }) => {
    bodies.push(await request.json())
    return ok(state.stored)
  }
  server.use(
    http.get(PATH, () => listOf([state.stored])),
    http.get(ONE, () => ok(state.stored)),
    http.post(PATH, record),
    http.put(ONE, record),
    http.put(`${ONE}/tools`, record),
    http.get('/api/v1/tools', () => listOf(tools)),
    http.get('/api/v1/mcp-servers', () => listOf([mcpServer()])),
  )
  return state
}

async function fill(user: User, label: string | RegExp, value: string) {
  const field = await screen.findByLabelText(label)
  await user.clear(field)
  if (value !== '') {
    await user.click(field)
    await user.paste(value)
  }
}

const press = (user: User, name: string) => user.click(screen.getByRole('button', { name }))

describe('agent list', () => {
  it('shows the state and the number of tools', async () => {
    hub(agent({ enabled: false }))
    renderApp('/agents')
    const row = (await screen.findByRole('link', { name: 'Mail agent' })).closest('tr') as HTMLElement
    expect(within(row).getByText('Disabled')).toBeVisible()
    expect(within(row).getByText('1')).toBeVisible()
  })
})

describe('agent form', () => {
  it('creates an agent once and opens its page', async () => {
    const { bodies } = hub()
    const user = renderApp('/agents/new')
    await fill(user, 'Name', 'Mail agent')
    await fill(user, 'Slug', 'mail-agent')
    await fill(user, 'System prompt', 'You send mails.\nBe brief.')
    await fill(user, /Most model calls/, '5')
    await user.tripleClick(screen.getByRole('button', { name: 'Create' }))
    expect(await screen.findByRole('heading', { name: 'Agent #1' })).toBeVisible()
    expect(bodies).toEqual([
      {
        name: 'Mail agent',
        slug: 'mail-agent',
        systemPrompt: 'You send mails.\nBe brief.',
        maxSteps: 5,
        enabled: true,
      },
    ])
  })

  it('finds mistakes before it sends anything and does not cut a long prompt', async () => {
    const { bodies } = hub()
    const user = renderApp('/agents/new')
    await fill(user, 'Slug', 'ok')
    await fill(user, 'Name', 'ok')
    await fill(user, 'System prompt', 'x'.repeat(8001))
    await fill(user, /Most model calls/, '9')
    await press(user, 'Create')
    const prompt = screen.getByLabelText('System prompt')
    expect(prompt).toHaveFocus()
    expect(prompt).toHaveValue('x'.repeat(8001))
    expect(prompt).toHaveAccessibleDescription(/At most 8,000 characters are allowed. This has 8,001/)
    expect(screen.getByLabelText(/Most model calls/)).toHaveAccessibleDescription(/from 1 to 8/)
    expect(bodies).toEqual([])
  })

  it('shows at the field what the hub says about the steps and the slug', async () => {
    hub()
    server.use(
      http.put(ONE, () =>
        failure(400, 'E005', 'Validation failed', [{ field: 'maxSteps', message: 'must be at most 6' }]),
      ),
    )
    // The hub was started again with a lower limit after the page had asked for it.
    const user = renderApp('/agents/1/edit')
    await fill(user, /Most model calls/, '8')
    await press(user, 'Save')
    await screen.findByRole('alert')
    expect(screen.getByLabelText(/Most model calls/)).toHaveAccessibleDescription(/must be at most 6/)
    server.use(http.put(ONE, () => failure(409, 'E016', 'An agent with this slug already exists')))
    await press(user, 'Save')
    await waitFor(() => expect(screen.getByLabelText('Slug')).toBeInvalid())
    expect(screen.getByLabelText(/Most model calls/)).toBeValid()
  })

  it('takes the limit of the steps from the hub', async () => {
    const { bodies } = hub()
    server.use(http.get('/api/v1/limits', () => ok(limits(5000, 6))))
    const user = renderApp('/agents/1/edit')
    const steps = await screen.findByLabelText(/Most model calls/)
    await waitFor(() => expect(steps).toHaveAccessibleDescription(/limit of the hub, which is 6\./))
    await fill(user, /Most model calls/, '7')
    await press(user, 'Save')
    expect(steps).toHaveAccessibleDescription(/from 1 to 6/)
    expect(bodies).toEqual([])
  })

  it('allows up to 25 steps if the hub does not say its limit', async () => {
    const { bodies } = hub()
    server.use(http.get('/api/v1/limits', () => failure(500, 'INTERNAL_ERROR', 'An unexpected error')))
    const user = renderApp('/agents/1/edit')
    await fill(user, /Most model calls/, '26')
    await press(user, 'Save')
    const steps = screen.getByLabelText(/Most model calls/)
    expect(steps).toHaveAccessibleDescription(/from 1 to 25.*at most 25/)
    expect(bodies).toEqual([])
    await fill(user, /Most model calls/, '25')
    await press(user, 'Save')
    await screen.findByRole('heading', { name: 'Agent #1' })
    expect(bodies).toEqual([expect.objectContaining({ maxSteps: 25 })])
  })

  it('saves without touching the enabled state, which may have changed', async () => {
    const { bodies } = hub(agent({ model: 'some/model', maxSteps: 3 }))
    const user = renderApp('/agents/1/edit')
    await fill(user, /Description/, '')
    await press(user, 'Save')
    await screen.findByRole('heading', { name: 'Agent #1' })
    expect(bodies).toEqual([
      {
        name: 'Mail agent',
        slug: 'mail-agent',
        systemPrompt: 'You send mails.',
        model: 'some/model',
        maxSteps: 3,
      },
    ])
  })
})

describe('enabling and disabling', () => {
  it('asks before it disables, and keeps settings that somebody else has just changed', async () => {
    const state = hub()
    const user = renderApp('/agents/1')
    await user.click(await screen.findByRole('button', { name: 'Disable…' }))
    const dialog = screen.getByRole('dialog', { name: 'Disable agent #1?' })
    expect(within(dialog).getByRole('button', { name: 'Go back' })).toHaveFocus()
    expect(state.bodies).toEqual([])
    state.stored = agent({ systemPrompt: 'Changed elsewhere', enabled: false })
    const answer = gate()
    server.use(
      http.put(ONE, async ({ request }) => {
        state.bodies.push(await request.json())
        await answer.opened
        return ok(state.stored)
      }),
    )
    await user.dblClick(within(dialog).getByRole('button', { name: 'Disable agent' }))
    answer.open()
    expect(await screen.findByText(/agent is now disabled/)).toBeVisible()
    expect(state.bodies).toEqual([
      expect.objectContaining({ systemPrompt: 'Changed elsewhere', enabled: false }),
    ])
  })

  it('enables without a question', async () => {
    const { bodies } = hub(agent({ enabled: false }))
    const user = renderApp('/agents/1')
    await user.click(await screen.findByRole('button', { name: 'Enable' }))
    await waitFor(() => expect(bodies).toEqual([expect.objectContaining({ enabled: true })]))
  })
})

describe('tool picker', () => {
  async function openPicker(path = '/agents/1') {
    const user = renderApp(path)
    await user.click(await screen.findByRole('button', { name: 'Change tools' }))
    await screen.findByRole('form', { name: 'Tools the agent may use' })
    return user
  }

  it('groups by server, starts with what the agent has and saves the whole list once', async () => {
    const { bodies } = hub()
    const user = await openPicker()
    const group = screen.getByRole('group', { name: 'Mail server' })
    expect(within(group).getByRole('checkbox', { name: 'mail.send_email' })).toBeChecked()
    await user.click(within(group).getByRole('checkbox', { name: 'mail.add' }))
    expect(screen.getByText(/2 chosen/)).toBeVisible()
    await user.dblClick(screen.getByRole('button', { name: 'Save tools' }))
    expect(await screen.findByText(/tools of the agent were saved/)).toBeVisible()
    expect(bodies).toEqual([{ toolIds: [11, 10] }])
  })

  it('does not let anybody choose an unclassified tool, and says why', async () => {
    hub()
    const user = await openPicker()
    const box = screen.getByRole('checkbox', { name: 'mail.drop all' })
    expect(box).toBeDisabled()
    expect(box).toHaveAccessibleDescription(/only SAFE and SENSITIVE tools can be given to an agent/)
    await user.click(box)
    expect(box).not.toBeChecked()
    expect(screen.getByRole('link', { name: 'Read and classify it' })).toHaveAttribute(
      'href',
      '/tools?server=3&name=drop+all',
    )
  })

  it('shows at each tool why the hub refused it, and saves nothing else', async () => {
    hub()
    let calls = 0
    server.use(
      http.put(`${ONE}/tools`, () => {
        calls++
        return failure(409, 'E019', 'Some tools cannot be given to an agent, see errors', [
          { field: '10', message: 'is UNCLASSIFIED, only SAFE and SENSITIVE tools can be used' },
          { field: '11', message: 'is no longer offered by its server' },
        ])
      }),
    )
    const user = await openPicker()
    await user.click(screen.getByRole('checkbox', { name: 'mail.add' }))
    await press(user, 'Save tools')
    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was changed')
    const add = screen.getByRole('checkbox', { name: 'mail.add' })
    expect(add).toBeInvalid()
    expect(add).toHaveAccessibleDescription(/^The hub refused it: is UNCLASSIFIED/)
    expect(screen.getByRole('checkbox', { name: 'mail.send_email' })).toHaveAccessibleDescription(
      /The hub refused it: is no longer offered/,
    )
    expect(screen.getByRole('checkbox', { name: 'mail.drop all' })).toBeValid()
    expect(add).toBeChecked()
    expect(calls).toBe(1)
  })

  it('takes a removed tool away only after it has said so', async () => {
    const { bodies } = hub(
      agent({
        tools: [
          { id: 11, qualifiedName: 'mail.send_email', offered: true },
          { id: 9, qualifiedName: 'mail.old', offered: false },
        ],
      }),
    )
    const user = renderApp('/agents/1')
    expect(await screen.findByText(/no longer offered by its server, so runs go without it/)).toBeVisible()
    await press(user, 'Change tools')
    expect(await screen.findByText(/Saving takes these tools away/)).toBeVisible()
    expect(screen.queryByRole('checkbox', { name: 'mail.old' })).toBeNull()
    await press(user, 'Save tools')
    const dialog = screen.getByRole('dialog', { name: 'Take tools away?' })
    expect(within(dialog).getByText('mail.old')).toBeVisible()
    expect(bodies).toEqual([])
    await user.click(within(dialog).getByRole('button', { name: 'Save tools' }))
    await waitFor(() => expect(bodies).toEqual([{ toolIds: [11] }]))
  })

  it('keeps an offered tool of the agent that is not among the loaded ones', async () => {
    const { bodies } = hub(agent(), [ADD])
    const user = await openPicker()
    expect(screen.getByRole('checkbox', { name: 'mail.send_email' })).toBeChecked()
    await press(user, 'Save tools')
    await waitFor(() => expect(bodies).toEqual([{ toolIds: [11] }]))
  })

  it('does not send more tools than the hub accepts', async () => {
    const many = Array.from({ length: 129 }, (_, index) => ({
      id: index + 100,
      qualifiedName: `mail.t${index}`,
      offered: true,
    }))
    const { bodies } = hub(agent({ tools: many }), [])
    const user = await openPicker()
    expect(screen.getByRole('button', { name: 'Save tools' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: 'mail.t0' }))
    expect(screen.getByRole('button', { name: 'Save tools' })).toBeEnabled()
    expect(bodies).toEqual([])
  })

  it('keeps the choice when the tools cannot be loaded again after a failure', async () => {
    hub()
    const user = await openPicker()
    await user.click(screen.getByRole('checkbox', { name: 'mail.add' }))
    server.use(
      http.put(`${ONE}/tools`, () => HttpResponse.error()),
      http.get('/api/v1/tools', () => failure(500, 'INTERNAL_ERROR', 'An unexpected error occurred')),
    )
    await press(user, 'Save tools')
    expect(await screen.findByRole('alert')).toHaveTextContent('not known whether the hub did it')
    expect(screen.getByRole('checkbox', { name: 'mail.add' })).toBeChecked()
  })
})
