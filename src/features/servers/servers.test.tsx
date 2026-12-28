import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { failure, gate, listOf, mcpServer, ok, tool } from '../../test/fixtures'
import { formatDateTime } from '../../components/format'
import { findText, pageText, reactTree, watchQueryClient } from '../../test/leaks'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'
import { check, EMPTY, movesElsewhere, valuesOf } from './server-form'

const PATH = '/api/v1/mcp-servers'
const ONE = `${PATH}/3`
const SECRET = 'Bearer s3cret-Value-42'

type User = ReturnType<typeof renderApp>

/** A hub with one server that records the bodies of all changes. */
function hub(stored = mcpServer()) {
  const bodies: unknown[] = []
  server.use(
    http.get(PATH, () => listOf([stored])),
    http.get(ONE, () => ok(stored)),
    http.get('/api/v1/tools', () => listOf([])),
    http.post(PATH, async ({ request }) => {
      bodies.push(await request.json())
      return ok(stored)
    }),
    http.put(ONE, async ({ request }) => {
      bodies.push(await request.json())
      return ok(stored)
    }),
  )
  return bodies
}

async function fill(user: User, label: string | RegExp, value: string) {
  const field = await screen.findByLabelText(label)
  await user.clear(field)
  if (value !== '') {
    await user.click(field)
    await user.paste(value)
  }
}

async function fillNew(user: User) {
  await fill(user, 'Name', 'Mail server')
  await fill(user, 'Slug', 'mail')
  await fill(user, 'Base URL', 'https://mail.test')
}

const press = (user: User, name: string | RegExp) => user.click(screen.getByRole('button', { name }))

describe('server list', () => {
  it('shows status, last check, tools and whether all were read', async () => {
    server.use(
      http.get(PATH, () =>
        listOf([
          mcpServer(),
          mcpServer({ id: 4, name: 'Other', status: 'UNREACHABLE', discoveryComplete: false, toolCount: 0 }),
        ]),
      ),
    )
    renderApp('/servers')
    const row = (await screen.findByRole('link', { name: 'Other' })).closest('tr') as HTMLElement
    expect(within(row).getByText('Unreachable')).toBeVisible()
    expect(within(row).getByText('No')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Mail server' })).toHaveAttribute('href', '/servers/3')
    expect(screen.getByText('Reachable')).toBeVisible()
  })

  it('reads the tools again and names the ones that were reset', async () => {
    hub()
    let calls = 0
    const answer = gate()
    server.use(
      http.post(`${ONE}/refresh`, async () => {
        calls++
        await answer.opened
        return ok(mcpServer({ resetTools: ['mail.send_email'] }))
      }),
    )
    const user = renderApp('/servers')
    await user.dblClick(await screen.findByRole('button', { name: 'Read tools of server #3 again' }))
    answer.open()
    expect(await screen.findByText('mail.send_email')).toBeVisible()
    expect(screen.getByText(/reset to UNCLASSIFIED and taken away from all agents/)).toBeVisible()
    expect(calls).toBe(1)
  })
})

describe('server page', () => {
  it('lists the tools that lost their level, with the reason and the time', async () => {
    hub()
    const resetAt = '2026-01-14T09:30:00Z'
    const queries: string[] = []
    server.use(
      http.get('/api/v1/tools', ({ request }) => {
        queries.push(new URL(request.url).searchParams.toString())
        return listOf([
          tool({ id: 1, qualifiedName: 'mail.a', resetAt, resetReason: 'DEFINITION_CHANGED' }),
          tool({ id: 2, qualifiedName: 'mail.b', resetAt, resetReason: 'DEFINITION_CHANGED_AT_RUN_START' }),
          tool({
            id: 3,
            qualifiedName: 'mail.c',
            resetAt,
            resetReason: 'DESTINATION_CHANGED',
            definitionHash: null,
          }),
          tool({ id: 4, qualifiedName: 'mail.d' }),
        ])
      }),
    )
    renderApp('/servers/3')
    const area = await screen.findByRole('region', { name: 'Reset tools' })
    const items = await within(area).findAllByRole('listitem')
    const time = formatDateTime(resetAt as unknown as Parameters<typeof formatDateTime>[0])
    expect(items.map((item) => item.textContent)).toEqual([
      `mail.a: Its definition had changed when the server was refreshed. Reset at ${time}`,
      `mail.b: Its definition had changed when a run started. Reset at ${time}`,
      `mail.c: The address or header name of its server changed. Reset at ${time}`,
    ])
    expect(within(area).getByText(/^1 of the tools cannot be classified/)).toBeVisible()
    expect(within(area).queryByText('This list is cut')).toBeNull()
    expect(queries).toEqual(['serverId=3&page=0&size=100'])
  })

  it('says when no tool was reset, and when the tools cannot be loaded', async () => {
    hub()
    const user = renderApp('/servers/3')
    expect(await screen.findByText(/None of the tools is waiting/)).toBeVisible()
    server.use(http.get('/api/v1/tools', () => failure(500, 'INTERNAL_ERROR', 'An unexpected error')))
    server.use(http.post(`${ONE}/refresh`, () => ok(mcpServer())))
    await user.click(screen.getByRole('button', { name: 'Read tools again' }))
    expect(await screen.findByText('The tools of the server could not be loaded')).toBeVisible()
  })

  it.each([
    [10, false],
    [11, true],
  ])('loads at most 1,000 tools and says that %s pages are cut: %s', async (totalPages, cut) => {
    hub()
    const pages: string[] = []
    server.use(
      http.get('/api/v1/tools', ({ request }) => {
        const page = new URL(request.url).searchParams.get('page') ?? ''
        pages.push(page)
        return listOf([tool({ id: Number(page) + 1 })], Number(page), totalPages, totalPages * 100)
      }),
    )
    renderApp('/servers/3')
    await screen.findByText(cut ? /None of these tools/ : /None of the tools/)
    expect(pages).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'])
    expect(screen.queryByText('This list is cut') !== null).toBe(cut)
    expect(screen.queryByText(/more than 1,000 tools. Only the first 1,000 were checked/) !== null).toBe(cut)
  })

  it('shows why a check failed', async () => {
    hub()
    server.use(
      http.post(`${ONE}/refresh`, () =>
        ok(
          mcpServer({
            status: 'UNREACHABLE',
            discoveryComplete: false,
            lastError: 'Could not connect to the server',
          }),
        ),
      ),
    )
    const user = renderApp('/servers/3')
    await user.click(await screen.findByRole('button', { name: 'Read tools again' }))
    expect(await screen.findByText('Could not connect to the server')).toBeVisible()
    expect(screen.getByText(/could not use the server/)).toBeVisible()
    expect(screen.queryByText(/were reset/)).toBeNull()
  })

  it('says that a lost check may have happened, and does not repeat it', async () => {
    hub()
    let calls = 0
    server.use(
      http.post(`${ONE}/refresh`, () => {
        calls++
        return HttpResponse.error()
      }),
    )
    const user = renderApp('/servers/3')
    await user.click(await screen.findByRole('button', { name: 'Read tools again' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('not known whether the hub did it')
    expect(calls).toBe(1)
  })

  it('deletes only after a confirmation, once, and goes to the list', async () => {
    hub()
    let deletions = 0
    let reads = 0
    server.use(
      http.get(ONE, () => {
        reads++
        return ok(mcpServer())
      }),
      http.delete(ONE, () => {
        deletions++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = renderApp('/servers/3')
    await user.click(await screen.findByRole('button', { name: 'Delete…' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete server #3?' })
    expect(dialog).toHaveTextContent('all agents lose these tools')
    expect(within(dialog).getByRole('button', { name: 'Go back' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(deletions).toBe(0)

    await press(user, 'Delete…')
    await user.dblClick(screen.getByRole('button', { name: 'Delete server' }))
    expect(await screen.findByRole('heading', { name: 'Servers' })).toBeVisible()
    expect(deletions).toBe(1)
    expect(reads).toBe(1)
  })
})

describe('server form', () => {
  it('registers a server without a header and opens its page', async () => {
    const bodies = hub()
    const user = renderApp('/servers/new')
    await fillNew(user)
    await press(user, 'Register')
    expect(await screen.findByRole('heading', { name: 'Server #3' })).toBeVisible()
    expect(bodies).toEqual([
      { name: 'Mail server', slug: 'mail', baseUrl: 'https://mail.test', endpointPath: '/mcp' },
    ])
  })

  it('finds mistakes before it sends anything, and moves to the first one', async () => {
    const bodies = hub()
    const user = renderApp('/servers/new')
    await fill(user, 'Slug', 'My Tools')
    await fill(user, 'Base URL', 'https://mail.test/path')
    await press(user, 'Register')
    expect(screen.getByLabelText('Name')).toHaveFocus()
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription(/Enter a value/)
    expect(screen.getByLabelText('Slug')).toHaveAccessibleDescription(/lowercase letters/)
    expect(screen.getByLabelText('Base URL')).toHaveAccessibleDescription(/nothing after it/)
    expect(bodies).toEqual([])
  })

  it.each([
    ['a header without a secret', 'Authorization', '', 'authSecret', /Enter the value/],
    ['a secret without a header', '', SECRET, 'authHeaderName', /needs the name of its header/],
    ['a short secret', 'X-Key', 'short', 'authSecret', /Use 8 to 4,096 characters/],
    ['a long secret', 'X-Key', 'x'.repeat(4097), 'authSecret', /Use 8 to 4,096 characters/],
    ['a secret with a space at the end', 'X-Key', 'long enough ', 'authSecret', /printable ASCII/],
    ['a secret with other letters', 'X-Key', 'schlüssel', 'authSecret', /printable ASCII/],
  ])('refuses %s', (_name, authHeaderName, secret, field, problem) => {
    const values = { ...EMPTY, name: 'a', slug: 'a', baseUrl: 'https://a.test', authHeaderName }
    expect(check(values, secret, true)[field]).toMatch(problem)
  })

  it('accepts a header without a new secret in an update, because one may be stored', () => {
    expect(check(valuesOf(mcpServerWire()), '', false).authSecret).toBeNull()
  })

  it.each([
    ['E007', 'Server URL is not valid', undefined, ['Base URL', 'Endpoint path']],
    ['E008', 'Server address is not allowed', undefined, ['Base URL']],
    ['E003', 'An MCP server with this name or slug already exists', undefined, ['Name', 'Slug']],
    [
      'E005',
      'Validation failed',
      [{ field: 'authHeaderName', message: 'must not be a reserved header' }],
      ['Auth header name (optional)'],
    ],
  ])('shows %s at the right fields', async (code, message, errors, labels) => {
    hub()
    server.use(http.post(PATH, () => failure(400, code, message, errors)))
    const user = renderApp('/servers/new')
    await fillNew(user)
    await press(user, 'Register')
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    const invalid = [...document.querySelectorAll('[aria-invalid="true"]')]
    expect(invalid).toEqual(labels.map((label) => screen.getByLabelText(label)))
    if (errors) {
      expect(invalid[0]).toHaveAccessibleDescription(/must not be a reserved header/)
    }
  })

  it('says no more about a refused address than the hub', async () => {
    hub()
    server.use(http.post(PATH, () => failure(400, 'E008', 'Server address is not allowed')))
    const user = renderApp('/servers/new')
    await fillNew(user)
    await press(user, 'Register')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Internal hosts have to be listed')
    expect(alert).not.toHaveTextContent('mail.test')
    expect(alert).not.toHaveTextContent('not known whether')
  })

  it('starts with what the hub has now and keeps the secret if nothing is entered', async () => {
    const bodies = hub()
    const user = renderApp('/servers/3/edit')
    await fill(user, 'Name', 'New name')
    expect(screen.getByLabelText('Secret')).toHaveAccessibleDescription(/Leave this empty to keep it/)
    await press(user, 'Save')
    expect(await screen.findByText('The server was saved')).toBeVisible()
    expect(bodies).toEqual([
      {
        name: 'New name',
        slug: 'mail',
        baseUrl: 'https://mail.test',
        endpointPath: '/mcp',
        authHeaderName: 'Authorization',
      },
    ])
  })

  it.each([
    ['Base URL', 'https://other.test'],
    ['Endpoint path', '/other'],
    ['Auth header name (optional)', 'X-Key'],
    ['Auth header name (optional)', ''],
  ])('warns of both consequences of changing %s to "%s"', async (label, value) => {
    const bodies = hub()
    server.use(
      http.put(ONE, async ({ request }) => {
        bodies.push(await request.json())
        return ok(
          mcpServer({ authSecretSet: false, status: 'NEVER_CHECKED', resetTools: ['mail.send_email'] }),
        )
      }),
    )
    const user = renderApp('/servers/3/edit')
    await screen.findByLabelText('Name')
    expect(screen.queryByText(/two consequences/)).toBeNull()
    await fill(user, label, value)
    const secret = /The stored secret is cleared/
    const tools = /Every classified tool of this server becomes UNCLASSIFIED and is detached from all agents/
    expect(screen.getByText(secret)).toBeVisible()
    expect(screen.getByText(tools)).toBeVisible()

    await press(user, 'Save')
    const dialog = screen.getByRole('dialog', { name: 'Change the destination of this server?' })
    expect(within(dialog).getByText(secret)).toBeVisible()
    expect(within(dialog).getByText(tools)).toBeVisible()
    expect(within(dialog).getByRole('button', { name: 'Go back' })).toHaveFocus()
    expect(bodies).toEqual([])
    await user.click(within(dialog).getByRole('button', { name: 'Save the change' }))
    expect(await screen.findByText('mail.send_email')).toBeVisible()
    expect(screen.getByText(/No secret is stored for its header now/)).toBeVisible()
    expect(screen.getByText(/cannot be classified before the hub has read them there/)).toBeVisible()
    expect(bodies).toHaveLength(1)
  })

  it('does not take another way of writing the same address for a new one', () => {
    const before = valuesOf(mcpServerWire())
    expect(movesElsewhere(before, { ...before, baseUrl: ' HTTPS://Mail.test/ ', endpointPath: '' })).toBe(
      false,
    )
    expect(movesElsewhere(before, { ...before, name: 'x', slug: 'y' })).toBe(false)
    expect(movesElsewhere(before, { ...before, baseUrl: 'https://mail.test:443' })).toBe(true)
    expect(movesElsewhere(before, { ...before, authHeaderName: 'authorization' })).toBe(true)
  })

  it('warns that a secret would travel unencrypted', async () => {
    hub()
    const user = renderApp('/servers/new')
    await fill(user, 'Base URL', 'http://mail.test')
    expect(screen.queryByText(/travels unencrypted/)).toBeNull()
    await fill(user, /Auth header name/, 'Authorization')
    expect(screen.getByText(/travels unencrypted/)).toBeVisible()
    await fill(user, 'Base URL', 'https://mail.test')
    expect(screen.queryByText(/travels unencrypted/)).toBeNull()
  })

  it('sends a registration once, however often somebody presses the button', async () => {
    const bodies = hub()
    const user = renderApp('/servers/new')
    await fillNew(user)
    await user.tripleClick(screen.getByRole('button', { name: 'Register' }))
    await screen.findByRole('heading', { name: 'Server #3' })
    expect(bodies).toHaveLength(1)
  })

  it('does not fill the form with old data if the current settings cannot be loaded', async () => {
    hub()
    const user = renderApp('/servers/3')
    const edit = await screen.findByRole('link', { name: 'Edit' })
    server.use(http.get(ONE, () => failure(500, 'INTERNAL_ERROR', 'An unexpected error occurred')))
    await user.click(edit)
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded')
    expect(screen.queryByLabelText('Name')).toBeNull()
  })
})

/** The types of the app hide the texts of the hub, those of the fixtures do not. */
function mcpServerWire() {
  return mcpServer() as unknown as Parameters<typeof valuesOf>[0]
}

describe('secret', () => {
  let app: ReturnType<typeof watchQueryClient>
  let output: string[]

  beforeEach(() => {
    app = watchQueryClient()
    output = []
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...values: unknown[]) => {
        output.push(values.map(String).join(' '))
      })
    }
  })

  function expectNoTrace() {
    expect(pageText()).not.toContain(SECRET)
    expect(findText(app.cached(), SECRET)).toEqual([])
    expect(findText(reactTree(), SECRET)).toEqual([])
    expect(output.join('\n')).not.toContain(SECRET)
  }

  async function enter(user: User) {
    await fillNew(user)
    await fill(user, /Auth header name/, 'Authorization')
    await fill(user, 'Secret', SECRET)
  }

  it('would be found by these checks', async () => {
    hub()
    const user = renderApp('/servers/new')
    await fill(user, 'Name', SECRET)
    expect(pageText()).toContain(SECRET)
    expect(findText(reactTree(), SECRET)).not.toEqual([])
    expect(findText(app.cached(), SECRET)).toEqual([])
    app.client().setQueryData(['x'], { deep: [new Map([['y', SECRET]])] })
    expect(findText(app.cached().queries, SECRET)).not.toEqual([])
    // How a mutation would keep it.
    const mutation = app
      .client()
      .getMutationCache()
      .build(app.client(), { mutationFn: () => Promise.resolve() })
    await mutation.execute({ authSecret: SECRET })
    expect(findText(app.cached().mutations, SECRET)).not.toEqual([])
  })

  it('has a field that hides it, cannot show it and takes no saved password', async () => {
    renderApp('/servers/new')
    const field = await screen.findByLabelText('Secret')
    expect(field).toHaveAttribute('type', 'password')
    expect(field).toHaveAttribute('autocomplete', 'new-password')
    expect(field).toHaveAttribute('autocapitalize', 'off')
    expect(field).toHaveAttribute('spellcheck', 'false')
    expect(screen.queryByRole('button', { name: /show|reveal/i })).toBeNull()
  })

  it('is not known to React even while it is in the field', async () => {
    hub()
    const user = renderApp('/servers/new')
    await enter(user)
    expect(screen.getByLabelText('Secret')).toHaveValue(SECRET)
    expect(findText(reactTree(), SECRET)).toEqual([])
    expect(document.documentElement.outerHTML).not.toContain(SECRET)
  })

  it('leaves the page before the answer arrives and is only in one request', async () => {
    const urls: string[] = []
    const bodies: string[] = []
    let answer = () => {}
    const released = new Promise<void>((resolve) => (answer = resolve))
    hub()
    server.use(
      http.post(PATH, async ({ request }) => {
        urls.push(request.url + JSON.stringify([...request.headers]))
        bodies.push(await request.text())
        await released
        return ok(mcpServer())
      }),
    )
    const user = renderApp('/servers/new')
    await enter(user)
    await press(user, 'Register')
    expect(screen.getByLabelText('Secret')).toHaveValue('')
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(pageText()).not.toContain(SECRET)
    expect(findText(app.cached(), SECRET)).toEqual([])
    expect(findText(reactTree(), SECRET)).toEqual([])
    answer()
    await screen.findByRole('heading', { name: 'Server #3' })
    expectNoTrace()
    expect(JSON.parse(bodies[0] ?? '')).toMatchObject({ authHeaderName: 'Authorization', authSecret: SECRET })
    expect(urls.join()).not.toContain(SECRET)
    expect(app.cached().mutations).toEqual([])
  })

  it.each([
    ['the hub refuses it', () => failure(409, 'E003', 'An MCP server with this name or slug already exists')],
    ['the connection breaks', () => HttpResponse.error()],
    ['the answer is broken', () => new HttpResponse('<html></html>')],
  ])('is gone and has to be entered again when %s', async (_name, answer) => {
    hub()
    server.use(http.post(PATH, answer))
    const user = renderApp('/servers/new')
    await enter(user)
    await press(user, 'Register')
    await screen.findByRole('alert')
    expect(screen.getByLabelText('Secret')).toHaveValue('')
    expect(screen.getByLabelText('Secret')).toHaveAccessibleDescription(/Enter the secret again/)
    expect(screen.getByLabelText('Name')).toHaveValue('Mail server')
    expectNoTrace()
  })

  it('leaves no trace after a change of the destination', async () => {
    const bodies = hub()
    const user = renderApp('/servers/3/edit')
    await fill(user, 'Base URL', 'https://other.test')
    await fill(user, 'Secret', SECRET)
    await press(user, 'Save')
    await press(user, 'Save the change')
    await screen.findByText('The server was saved')
    expect(bodies).toEqual([expect.objectContaining({ authSecret: SECRET, baseUrl: 'https://other.test' })])
    expectNoTrace()
  })

  it('is forgotten with the page when somebody logs out before sending it', async () => {
    const bodies = hub()
    const user = renderApp('/servers/new')
    await enter(user)
    await press(user, 'Log out')
    await screen.findByText('You are logged out.')
    expectNoTrace()
    expect(bodies).toEqual([])
  })
})
