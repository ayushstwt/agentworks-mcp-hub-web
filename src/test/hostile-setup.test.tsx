import { screen, within } from '@testing-library/react'
import { http } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { agent, failure, HOSTILE, listOf, mcpServer, ok, run, tool, VERY_LONG } from './fixtures'
import { renderApp } from './render'
import { server } from './server'

/** The same texts in every field that a hub could send them in. */
function hub(text: string) {
  const badServer = mcpServer({
    name: text,
    slug: text,
    baseUrl: text,
    endpointPath: text,
    authHeaderName: text,
    lastError: text,
    status: 'UNREACHABLE',
    resetTools: [text],
  })
  const badTool = tool({
    name: text,
    qualifiedName: text,
    title: text,
    description: text,
    inputSchema: { [text]: text },
    // None of these can hold a text according to the API. A broken hub could send one all the same.
    riskLevel: 'UNCLASSIFIED',
    definitionHash: text,
    resetAt: text,
    resetReason: text as 'DEFINITION_CHANGED',
  })
  const badAgent = agent({
    name: text,
    slug: text,
    description: text,
    systemPrompt: text,
    model: text,
    tools: [
      { id: 11, qualifiedName: text, offered: false },
      { id: 12, qualifiedName: text, offered: true },
    ],
  })
  server.use(
    http.get('/api/v1/mcp-servers', () => listOf([badServer])),
    http.get('/api/v1/mcp-servers/3', () => ok(badServer)),
    http.post('/api/v1/mcp-servers/3/refresh', () => ok(badServer)),
    http.put('/api/v1/mcp-servers/3', () => ok(badServer)),
    http.get('/api/v1/tools', ({ request }) => {
      // The dialog asks for removed tools too, but needs one that can be classified.
      const { searchParams } = new URL(request.url)
      const removed = searchParams.has('includeRemoved') && !searchParams.has('name')
      return listOf([removed ? { ...badTool, removedAt: text } : badTool])
    }),
    http.put('/api/v1/tools/11/risk', () => failure(409, 'E035', text)),
    http.get('/api/v1/agents', () => listOf([badAgent])),
    http.get('/api/v1/agents/1', () => ok(badAgent)),
    http.post('/api/v1/agents', () => failure(400, 'E005', text, [{ field: 'name', message: text }])),
    http.put('/api/v1/agents/1/tools', () => failure(409, 'E019', text, [{ field: '12', message: text }])),
    http.post('/api/v1/agents/1/runs', () =>
      ok(run({ steps: [], agentName: text, inputMessage: text, finalAnswer: text })),
    ),
    http.get('/api/v1/runs/100', () => ok(run({ steps: [], agentName: text, finalAnswer: text }))),
  )
}

type User = ReturnType<typeof renderApp>

const button = async (user: User, name: string) => user.click(await screen.findByRole('button', { name }))

const SCREENS: [name: string, path: string, act: (user: User) => Promise<unknown>][] = [
  ['server list', '/servers', () => screen.findByRole('table')],
  [
    'server list after a check',
    '/servers',
    async (user) => {
      await button(user, 'Read tools of server #3 again')
      await screen.findByText(/were reset to UNCLASSIFIED/)
    },
  ],
  [
    'server page',
    '/servers/3',
    async () => within(await screen.findByRole('region', { name: 'Reset tools' })).findByRole('listitem'),
  ],
  ['deletion of a server', '/servers/3', (user) => button(user, 'Delete…')],
  ['server form', '/servers/3/edit', () => screen.findByLabelText('Name')],
  ['tool catalog', '/tools', () => screen.findByRole('table')],
  [
    'classify dialog',
    '/tools',
    async (user) => {
      await button(user, 'Read and classify tool #11')
      await screen.findByRole('checkbox', { name: /I have read/ })
    },
  ],
  [
    'classify dialog after E035',
    '/tools',
    async (user) => {
      await button(user, 'Read and classify tool #11')
      await user.click(await screen.findByRole('radio', { name: /^SAFE/ }))
      await user.click(screen.getByRole('checkbox', { name: /I have read/ }))
      await button(user, 'Save risk level')
      await screen.findByText(/Below is the tool as the hub has it now/)
    },
  ],
  ['removed tool', '/tools?removed=1', () => screen.findByText('Removed')],
  ['agent list', '/agents', () => screen.findByRole('table')],
  ['agent page', '/agents/1', () => screen.findByRole('list', { name: 'Tools of this agent' })],
  ['disabling of an agent', '/agents/1', (user) => button(user, 'Disable…')],
  ['agent form', '/agents/1/edit', () => screen.findByLabelText('System prompt')],
  [
    'errors of a form',
    '/agents/new',
    async (user) => {
      await user.type(await screen.findByLabelText('Name'), 'a')
      await user.type(screen.getByLabelText('Slug'), 'a')
      await user.type(screen.getByLabelText('System prompt'), 'a')
      await button(user, 'Create')
      await screen.findByRole('alert')
    },
  ],
  [
    'tool picker with refused tools',
    '/agents/1',
    async (user) => {
      await button(user, 'Change tools')
      await button(user, 'Save tools')
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save tools' }))
      await screen.findByText(/The hub refused it/)
    },
  ],
  [
    'result of a run',
    '/agents/1',
    async (user) => {
      await user.type(await screen.findByLabelText('Message to the agent'), 'a')
      await button(user, 'Start run')
      await screen.findByRole('region', { name: 'Result of the run' })
    },
  ],
]

describe.each(SCREENS)('%s', (_name, path, act) => {
  beforeEach(() => {
    delete (window as { pwned?: unknown }).pwned
  })

  it('shows hostile texts as plain text with every hidden character marked', async () => {
    hub(HOSTILE)
    await act(renderApp(path))
    expect(document.querySelector('script, img, iframe')).toBeNull()
    expect('pwned' in window).toBe(false)
    expect(screen.getAllByText('U+202E').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/<script>window.pwned=1/).length).toBeGreaterThan(0)
    // Only a textarea holds the original, because it is edited there.
    const page = document.body.cloneNode(true) as HTMLElement
    page.querySelectorAll('textarea').forEach((field) => field.remove())
    expect(page.textContent).not.toMatch(/[\u202A-\u202E\u200B]/)
    expect(document.title).not.toContain('script')
    document
      .querySelectorAll('a')
      .forEach((link) => expect(link.getAttribute('href')).toMatch(/^(\/(?!\/)|#main)/))
    document.querySelectorAll('*').forEach((element) => {
      for (const { name, value } of element.attributes) {
        expect(name).not.toMatch(/^on/)
        if (!(element instanceof HTMLInputElement && name === 'value') && name !== 'href') {
          expect(value).not.toMatch(/[<>\u202E\u200B]/)
        }
      }
    })
  })

  it('survives very long texts', async () => {
    hub(VERY_LONG)
    await act(renderApp(path))
    expect(screen.getByRole('main')).toBeVisible()
    expect(screen.queryByText(/Something went wrong/)).toBeNull()
  })
})
