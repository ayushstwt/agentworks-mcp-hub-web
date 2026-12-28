import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import {
  NOW,
  agentsHandler,
  approval,
  failure,
  HOSTILE,
  limits,
  listOf,
  ok,
  run,
  step,
  VERY_LONG,
} from '../../test/fixtures'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'

/** Answers with the given function and records the query of each request. */
function hub(answer: (query: URLSearchParams) => ReturnType<typeof listOf>) {
  const queries: URLSearchParams[] = []
  server.use(
    agentsHandler({ id: 1, name: 'Mail agent' }, { id: 2, name: 'Bad\u202Eagent' }),
    http.get('/api/v1/runs', ({ request }) => {
      const query = new URL(request.url).searchParams
      queries.push(query)
      return answer(query)
    }),
  )
  return queries
}

const last = (queries: URLSearchParams[]) => queries.at(-1)?.toString()
const EVERYTHING = 'page=0&size=20'

function setDays(from: string, to: string) {
  fireEvent.change(screen.getByLabelText('First day (UTC)'), { target: { value: from } })
  fireEvent.change(screen.getByLabelText('Last day (UTC)'), { target: { value: to } })
}

describe('run list', () => {
  it('opens with the runs of all agents, also of deleted ones', async () => {
    const queries = hub(() =>
      listOf([
        run(),
        run({ id: 99, agentId: 5, agentName: 'Deleted agent', status: 'FAILED', errorCode: 'E024' }),
      ]),
    )
    renderApp('/runs')
    const row = (await screen.findByRole('link', { name: '#99' })).closest('tr') as HTMLElement
    expect(within(row).getByText('Deleted agent')).toBeVisible()
    expect(within(row).getByText('Failed')).toBeVisible()
    expect(within(row).getByText('E024')).toBeVisible()
    expect(screen.getByRole('link', { name: '#100' })).toHaveAttribute('href', '/runs/100')
    expect(last(queries)).toBe(EVERYTHING)
    expect(screen.queryByText(/address was not valid/)).toBeNull()
  })

  it('shows the id of an agent without a name', async () => {
    hub(() => listOf([{ ...run(), agentName: undefined }]))
    renderApp('/runs')
    expect(await screen.findByRole('cell', { name: 'Agent #1' })).toBeVisible()
  })

  it('filters by status, agent and days, alone and together, and keeps that in the address', async () => {
    const queries = hub(() => listOf([run()], 0, 3, 50))
    const user = renderApp('/runs?page=2')
    await screen.findByRole('link', { name: '#100' })
    expect(last(queries)).toBe('page=1&size=20')

    await user.selectOptions(screen.getByLabelText('Status'), 'Limit reached')
    await waitFor(() => expect(last(queries)).toBe('status=MAX_STEPS_REACHED&page=0&size=20'))
    await user.selectOptions(screen.getByLabelText('Status'), 'All')
    await user.selectOptions(
      screen.getByLabelText('Agent'),
      await screen.findByRole('option', { name: 'Bad[U+202E]agent' }),
    )
    await waitFor(() => expect(last(queries)).toBe('agentId=2&page=0&size=20'))
    await user.selectOptions(screen.getByLabelText('Agent'), 'All agents')
    setDays('2026-01-10', '2026-01-15')
    await user.click(screen.getByRole('button', { name: 'Apply days' }))
    await waitFor(() => expect(last(queries)).toBe('from=2026-01-10&to=2026-01-15&page=0&size=20'))

    await user.selectOptions(screen.getByLabelText('Status'), 'Failed')
    await user.selectOptions(screen.getByLabelText('Agent'), 'Mail agent')
    const all = 'status=FAILED&agentId=1&from=2026-01-10&to=2026-01-15'
    await waitFor(() => expect(last(queries)).toBe(`${all}&page=0&size=20`))
    expect(window.location.search).toBe('?status=FAILED&agent=1&from=2026-01-10&to=2026-01-15')

    await user.click(await screen.findByRole('button', { name: 'Next' }))
    await waitFor(() => expect(last(queries)).toBe(`${all}&page=1&size=20`))

    await user.click(screen.getByRole('button', { name: 'Clear days' }))
    await waitFor(() => expect(last(queries)).toBe('status=FAILED&agentId=1&page=0&size=20'))
    expect(screen.getByLabelText('First day (UTC)')).toHaveValue('')
  })

  it('reads the filters and the page size from the address', async () => {
    const queries = hub(() => listOf([run()], 1, 2, 60))
    const user = renderApp('/runs?status=COMPLETED&agent=1&from=2024-02-29&to=2024-02-29&size=50&page=2')
    await screen.findByRole('link', { name: '#100' })
    expect(last(queries)).toBe('status=COMPLETED&agentId=1&from=2024-02-29&to=2024-02-29&page=1&size=50')
    expect(screen.getByLabelText('Status')).toHaveValue('COMPLETED')
    expect(screen.getByLabelText('First day (UTC)')).toHaveValue('2024-02-29')
    await user.click(screen.getByRole('button', { name: 'Previous' }))
    await waitFor(() => expect(queries.at(-1)?.get('page')).toBe('0'))
    expect(queries.at(-1)?.get('size')).toBe('50')
  })

  it.each([
    ['2026-01-10', '', 'Enter both days.'],
    ['', '2026-01-10', 'Enter both days.'],
    ['2026-01-11', '2026-01-10', 'The first day must not be after the last day.'],
    ['1969-12-31', '2026-01-10', 'Enter complete dates from 1970 on.'],
    ['2025-10-01', '2025-12-30', 'At most 90 days are allowed, both included. These are 91.'],
  ])('does not ask the hub for the days %s to %s', async (from, to, problem) => {
    const queries = hub(() => listOf([run()]))
    const user = renderApp('/runs')
    await screen.findByRole('link', { name: '#100' })
    setDays(from, to)
    await user.click(screen.getByRole('button', { name: 'Apply days' }))
    expect(screen.getByRole('alert')).toHaveTextContent(problem)
    expect(queries.map(String)).toEqual([EVERYTHING])
  })

  it('takes the longest range from the hub and counts both days', async () => {
    const queries = hub(() => listOf([run()]))
    server.use(http.get('/api/v1/limits', () => ok(limits(8000, 8, 30))))
    const user = renderApp('/runs')
    expect(await screen.findByText(/at most 30 days/)).toBeVisible()
    await screen.findByRole('link', { name: '#100' })
    setDays('2026-01-01', '2026-01-31')
    await user.click(screen.getByRole('button', { name: 'Apply days' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'At most 30 days are allowed, both included. These are 31.',
    )
    setDays('2026-01-01', '2026-01-30')
    await user.click(screen.getByRole('button', { name: 'Apply days' }))
    await waitFor(() => expect(last(queries)).toBe('from=2026-01-01&to=2026-01-30&page=0&size=20'))
  })

  it('allows 366 days if the hub does not say its limit', async () => {
    const queries = hub(() => listOf([run()]))
    server.use(http.get('/api/v1/limits', () => failure(500, 'INTERNAL_ERROR', 'An unexpected error')))
    const user = renderApp('/runs')
    await screen.findByRole('link', { name: '#100' })
    setDays('2024-01-01', '2025-01-01')
    await user.click(screen.getByRole('button', { name: 'Apply days' }))
    expect(screen.getByRole('alert')).toHaveTextContent('At most 366 days')
    setDays('2024-01-01', '2024-12-31')
    await user.click(screen.getByRole('button', { name: 'Apply days' }))
    await waitFor(() => expect(last(queries)).toBe('from=2024-01-01&to=2024-12-31&page=0&size=20'))
  })

  it('shows what the hub says about a range that is too long for it', async () => {
    hub(() =>
      failure(400, 'E005', 'Validation failed', [
        { field: 'from', message: 'must be at most 90 days before the end of the range' },
      ]),
    )
    renderApp('/runs?from=2025-01-01&to=2026-01-01')
    expect(await screen.findByRole('alert')).toHaveTextContent('from: must be at most 90 days')
  })

  it('names a deleted agent in the filter as soon as its runs are there', async () => {
    const queries = hub(() => listOf([run({ agentId: 5, agentName: 'Deleted agent' })]))
    renderApp('/runs?agent=5')
    expect(await screen.findByRole('option', { name: 'Deleted agent' })).toBeInTheDocument()
    expect(screen.getByLabelText('Agent')).toHaveValue('5')
    expect(last(queries)).toBe('agentId=5&page=0&size=20')
  })

  it('shows the runs even if the agents cannot be loaded', async () => {
    hub(() => listOf([run()]))
    server.use(http.get('/api/v1/agents', () => failure(500, 'INTERNAL_ERROR', 'Broken')))
    renderApp('/runs?agent=7')
    expect(await screen.findByRole('link', { name: '#100' })).toBeVisible()
    expect(await screen.findByText(/agents to choose from could not be loaded/)).toBeVisible()
    expect(screen.getByRole('option', { name: 'Agent #7' })).toBeInTheDocument()
  })

  it('goes through the pages', async () => {
    hub((query) => {
      const page = Number(query.get('page'))
      return listOf([run({ id: 100 - page })], page, 2, 21)
    })
    const user = renderApp('/runs')
    await screen.findByRole('link', { name: '#100' })
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('link', { name: '#99' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('polls every 10 seconds', async () => {
    vi.useFakeTimers({ now: NOW })
    const queries = hub(() => listOf([run({ id: 1 + queries.length })]))
    renderApp('/runs')
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(queries).toHaveLength(1)
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(queries).toHaveLength(2)
    expect(screen.getByRole('link', { name: '#3' })).toBeVisible()
  })

  it('says that an older hub is too old', async () => {
    hub(() => failure(404, 'E001', 'Resource not found'))
    renderApp('/runs')
    expect(await screen.findByRole('alert')).toHaveTextContent('This UI needs a newer hub')
    expect(screen.queryByText('The runs could not be loaded')).toBeNull()
  })

  it('does not call the hub old for other errors', async () => {
    hub(() => failure(500, 'INTERNAL_ERROR', 'Unexpected error'))
    renderApp('/runs')
    expect(await screen.findByRole('alert')).toHaveTextContent('The runs could not be loaded')
    expect(screen.queryByText('This UI needs a newer hub')).toBeNull()
  })

  it.each([
    'status=%3Cimg%20src%3Dx%20onerror%3D%22window.pwned%3D1%22%3E',
    'status=toString',
    'status=completed',
    'agent=1%20or%201%3D1',
    'agent=-1',
    'agent=1%26status%3DFAILED',
    'from=2026-02-30&to=2026-03-01',
    'from=2026-1-1&to=2026-01-02',
    'from=2026-01-01',
    'from=2026-01-02&to=2026-01-01',
    'from=2026-01-01T00%3A00%3A00Z&to=%E2%80%AE2026',
    'page=0',
    'page=1e3',
    'page=99999999999999',
    'size=101',
    'size=javascript%3Aalert(1)',
  ])('ignores the parameters %s', async (search) => {
    const queries = hub(() => listOf([run()]))
    renderApp(`/runs?${search}`)
    await screen.findByRole('link', { name: '#100' })
    expect(queries.map(String)).toEqual([EVERYTHING])
    expect(screen.getByText('A part of the address was not valid and is ignored.')).toBeVisible()
    expect(document.querySelector('script, img')).toBeNull()
    expect(document.body.innerHTML).not.toMatch(/pwned|javascript:|\u202E/)
    expect(window).not.toHaveProperty('pwned')
  })

  it('shows hostile names of agents as text', async () => {
    hub(() =>
      listOf([run({ agentId: 5, agentName: HOSTILE }), run({ id: 99, agentId: 6, agentName: VERY_LONG })]),
    )
    renderApp('/runs?agent=5')
    const row = (await screen.findByRole('link', { name: '#100' })).closest('tr') as HTMLElement
    expect(row).toHaveTextContent('<script>window.pwned=1</script><img src=x onerror="window.pwned=2">')
    expect(within(row).getByText('U+202E')).toBeVisible()
    expect(screen.getByRole('option', { name: /\[U\+202E\]txt\.exe/ })).toBeInTheDocument()
    expect(screen.getByText(VERY_LONG).closest('td')).toHaveClass('excerpt')
    expect(document.querySelector('script, img')).toBeNull()
    expect(document.body.textContent).not.toContain('\u202E')
    expect(window).not.toHaveProperty('pwned')
  })
})

describe('run detail', () => {
  it('shows the status, the numbers and the trace with its approvals', async () => {
    server.use(
      http.get('/api/v1/runs/100', () =>
        ok(
          run({
            steps: [
              step({ seq: 1 }),
              step({
                seq: 2,
                type: 'APPROVAL_REQUESTED',
                toolId: 11,
                toolName: 'mail.send_email',
                outcome: 'PENDING',
                approvalId: 7,
              }),
              step({
                seq: 3,
                type: 'APPROVAL_DECIDED',
                toolId: 11,
                toolName: 'mail.send_email',
                outcome: 'APPROVED',
                durationMs: 75_000,
              }),
              step({
                seq: 4,
                type: 'TOOL_CALL',
                toolId: 11,
                toolName: 'mail.send_email',
                arguments: '{"to":"a@example.com"}',
                result: 'Email was sent',
              }),
              step({ seq: 5, type: 'TOOL_CALL', toolName: 'made.up', outcome: 'DENIED' }),
            ],
            approvals: [approval({ status: 'APPROVED' })],
          }),
        ),
      ),
    )
    renderApp('/runs/100')
    const steps = within(await screen.findByRole('list', { name: 'Trace' })).getAllByRole('listitem')
    expect(steps).toHaveLength(5)
    expect(steps[1]).toHaveTextContent('Approval requested')
    expect(within(steps[1] as HTMLElement).getByRole('link', { name: 'Approval #7' })).toHaveAttribute(
      'href',
      '/approvals/7',
    )
    expect(steps[2]).toHaveTextContent('decided after 1 min 15 s')
    expect(steps[3]).toHaveTextContent('Email was sent')
    expect(steps[3]).toHaveTextContent('Success')
    expect(steps[4]).toHaveTextContent('not executed')
    expect(screen.getByText('310 in, 54 out')).toBeVisible()
    expect(screen.getByText(/after 2\.0 s/)).toBeVisible()
    expect(screen.getByRole('group', { name: 'Answer' })).toHaveTextContent('17 plus 25 is 42.')
    expect(screen.getByText('Mail agent')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Runs of this agent' })).toHaveAttribute('href', '/runs?agent=1')
    expect(screen.queryByRole('button', { name: 'Cancel run…' })).toBeNull()
  })

  /** The links in each step of the trace, in order. */
  async function linksOfSteps(values: Parameters<typeof run>[0]) {
    server.use(http.get('/api/v1/runs/100', () => ok(run(values))))
    renderApp('/runs/100')
    const steps = within(await screen.findByRole('list', { name: 'Trace' })).getAllByRole('listitem')
    return steps.map((item) =>
      within(item)
        .queryAllByRole('link')
        .map((link) => link.getAttribute('href')),
    )
  }

  it('links each request to its own approval, even for the same tool', async () => {
    const requested = { type: 'APPROVAL_REQUESTED', toolId: 11, outcome: 'PENDING' } as const
    const links = await linksOfSteps({
      steps: [
        step({ ...requested, seq: 1, approvalId: 8 }),
        step({ ...requested, seq: 2, approvalId: 7 }),
        step({ seq: 3, type: 'APPROVAL_DECIDED', toolId: 11, outcome: 'APPROVED' }),
        step({ seq: 4, type: 'APPROVAL_DECIDED', toolId: 12, outcome: 'DENIED', approvalId: 9 }),
      ],
      approvals: [
        approval({ id: 7 }),
        approval({ id: 8 }),
        approval({ id: 9, toolId: 12, status: 'DENIED', decidedBy: 'system' }),
      ],
    })
    expect(links).toEqual([['/approvals/8'], ['/approvals/7'], [], ['/approvals/9']])
  })

  it('links a step without an approval id if only one approval is possible', async () => {
    const links = await linksOfSteps({
      steps: [
        step({ seq: 1, type: 'APPROVAL_REQUESTED', toolId: 11, outcome: 'PENDING' }),
        step({ seq: 2, type: 'APPROVAL_DECIDED', toolId: 12, outcome: 'APPROVED' }),
        step({ seq: 3, type: 'APPROVAL_DECIDED', toolId: null, outcome: 'APPROVED' }),
        step({ seq: 4, type: 'TOOL_CALL', toolId: 11 }),
      ],
      approvals: [approval({ id: 7, toolId: 11 }), approval({ id: 8, toolId: 12 })],
    })
    expect(links).toEqual([['/approvals/7'], ['/approvals/8'], [], []])
  })

  it('shows a run in which everything that can be null is null', async () => {
    server.use(
      http.get('/api/v1/runs/100', () =>
        ok(
          run({
            inputMessage: null,
            finalAnswer: null,
            finishedAt: null,
            steps: [step({ type: 'TOOL_CALL' })],
            approvals: [approval({ toolId: null, arguments: null })],
          }),
        ),
      ),
    )
    renderApp('/runs/100')
    expect(await screen.findByRole('list', { name: 'Trace' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Answer' })).toBeNull()
    expect(document.body.textContent).not.toMatch(/null|undefined|NaN|Invalid Date/)
  })

  it.each(['seq', 'type', 'outcome', 'durationMs', 'recordedAt'])(
    'refuses a trace whose step has no %s',
    async (field) => {
      server.use(
        http.get('/api/v1/runs/100', () => ok({ ...run(), steps: [{ ...step({}), [field]: undefined }] })),
      )
      renderApp('/runs/100')
      expect(await screen.findByRole('alert')).toHaveTextContent('The hub gave an unexpected answer')
    },
  )

  it('shows the name of a deleted agent, a very long one, or the id if there is none', async () => {
    let agentName: string | undefined = 'Deleted agent'
    server.use(http.get('/api/v1/runs/100', () => ok({ ...run({ agentId: 5 }), agentName })))
    const user = renderApp('/runs/100')
    expect(await screen.findByText('Deleted agent')).toBeVisible()
    agentName = VERY_LONG
    await user.click(await screen.findByRole('button', { name: 'Refresh' }))
    expect(await screen.findByText(VERY_LONG)).toBeVisible()
    agentName = undefined
    await user.click(await screen.findByRole('button', { name: 'Refresh' }))
    expect(await screen.findByText('Agent #5')).toBeVisible()
  })

  it('does not guess when a step could belong to several approvals', async () => {
    server.use(
      http.get('/api/v1/runs/100', () =>
        ok(
          run({
            steps: [step({ type: 'APPROVAL_REQUESTED', toolId: 11, outcome: 'PENDING' })],
            approvals: [approval({ id: 7 }), approval({ id: 8 })],
          }),
        ),
      ),
    )
    renderApp('/runs/100')
    expect(within(await screen.findByRole('list', { name: 'Trace' })).queryByRole('link')).toBeNull()
    expect(
      within(screen.getByRole('list', { name: 'Approvals of this run' })).getAllByRole('link'),
    ).toHaveLength(2)
  })

  it('shows hostile texts as text everywhere', async () => {
    server.use(
      http.get('/api/v1/runs/100', () =>
        ok(
          run({
            agentName: HOSTILE,
            inputMessage: HOSTILE,
            finalAnswer: HOSTILE,
            errorCode: HOSTILE,
            steps: [step({ type: 'TOOL_CALL', toolName: HOSTILE, arguments: HOSTILE, result: HOSTILE })],
          }),
        ),
      ),
    )
    renderApp('/runs/100')
    await screen.findByRole('list', { name: 'Trace' })
    expect(screen.getAllByText('U+202E')).toHaveLength(7)
    expect(document.querySelector('script, img')).toBeNull()
    expect(document.body.textContent).not.toContain('\u202E')
    expect(window).not.toHaveProperty('pwned')
  })

  it('polls while the run goes on and stops when it is over', async () => {
    vi.useFakeTimers({ now: NOW })
    let requests = 0
    server.use(
      http.get('/api/v1/runs/100', () => {
        requests++
        return ok(requests < 3 ? run({ status: 'RUNNING', finishedAt: null, finalAnswer: null }) : run())
      }),
    )
    renderApp('/runs/100')
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(screen.getByText('Running')).toBeVisible()
    await act(() => vi.advanceTimersByTimeAsync(6_000))
    expect(requests).toBe(3)
    expect(screen.getByText('Completed')).toBeVisible()
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(requests).toBe(3)
  })

  function waitingRun(cancel: () => Response) {
    const state = { cancelled: false, requests: 0 }
    server.use(
      http.get('/api/v1/runs/100', () =>
        ok(
          state.cancelled
            ? run({ status: 'CANCELLED', approvals: [approval({ status: 'CANCELLED' })] })
            : run({
                status: 'AWAITING_APPROVAL',
                finishedAt: null,
                finalAnswer: null,
                approvals: [approval()],
              }),
        ),
      ),
      http.post('/api/v1/runs/100/cancel', () => {
        state.requests++
        state.cancelled = true
        return cancel()
      }),
    )
    return state
  }

  it('links a waiting run to its approval and cancels it after a confirmation', async () => {
    const state = waitingRun(() => ok(run({ status: 'CANCELLED', steps: [] })))
    const user = renderApp('/runs/100')
    const notice = (await screen.findByText('This run waits for a decision')).closest(
      '[role=status]',
    ) as HTMLElement
    expect(within(notice).getByRole('link', { name: 'Approval #7' })).toHaveAttribute('href', '/approvals/7')

    await user.click(screen.getByRole('button', { name: 'Cancel run…' }))
    expect(state.requests).toBe(0)
    await user.click(
      within(screen.getByRole('dialog', { name: 'Cancel run #100?' })).getByRole('button', {
        name: 'Cancel run',
      }),
    )
    expect(await screen.findByText('You cancelled this run.')).toBeVisible()
    expect(state.requests).toBe(1)
    expect((await screen.findAllByText('Cancelled')).length).toBeGreaterThan(0)
  })

  it('explains that a run cannot be cancelled any more', async () => {
    waitingRun(() => failure(409, 'E031', 'The run is not waiting for an approval'))
    const user = renderApp('/runs/100')
    await user.click(await screen.findByRole('button', { name: 'Cancel run…' }))
    await user.click(screen.getByRole('button', { name: 'Cancel run' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('is not waiting for an approval any more')
  })
})
