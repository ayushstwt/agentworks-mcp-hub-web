import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { IDLE_MS, isLoggedIn } from '../../auth/session'
import { NOW, agent, approval, failure, gate, HOSTILE, limits, ok, run, step } from '../../test/fixtures'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'

const RUNS = '/api/v1/agents/1/runs'
const FIXED = { requestedAt: '2026-01-15T10:15:31Z', expiresAt: '2026-01-15T10:45:31Z' }

type Answer = () => Response | Promise<Response>

/** @param stored what the hub has afterwards */
function hub(answer: Answer, stored = run({ steps: [] }), values = agent()) {
  const bodies: unknown[] = []
  server.use(
    http.get('/api/v1/agents/1', () => ok(values)),
    http.get('/api/v1/runs/100', () => ok(stored)),
    http.post(RUNS, async ({ request }) => {
      bodies.push(await request.json())
      return answer()
    }),
  )
  return bodies
}

async function start(message = 'What is 17 plus 25?', user = renderApp('/agents/1')) {
  await user.click(await screen.findByLabelText('Message to the agent'))
  await user.paste(message)
  await user.click(screen.getByRole('button', { name: 'Start run' }))
  return user
}

const never = () => new Promise<Response>(() => {})

describe('run panel', () => {
  it('starts one run, however often somebody presses the button', async () => {
    const answer = gate()
    const bodies = hub(async () => {
      await answer.opened
      return ok(run({ steps: [] }))
    })
    const user = renderApp('/agents/1')
    await user.type(await screen.findByLabelText('Message to the agent'), 'Hello')
    await user.tripleClick(screen.getByRole('button', { name: 'Start run' }))
    answer.open()
    await screen.findByRole('region', { name: 'Result of the run' })
    expect(bodies).toEqual([{ message: 'Hello' }])
  })

  it('sends the message and shows the run with its trace', async () => {
    const steps = [
      step({ seq: 1, type: 'TOOL_CALL', toolName: 'calc.add', arguments: '{"a":17}', result: '42' }),
    ]
    const bodies = hub(() => ok(run({ steps: [step({ seq: 1 })] })), run({ steps }))
    await start()
    const result = await screen.findByRole('region', { name: 'Result of the run' })
    expect(await within(result).findByText('calc.add')).toBeVisible()
    expect(within(result).getByText('17 plus 25 is 42.')).toBeVisible()
    expect(within(result).getByRole('link', { name: 'Run #100' })).toHaveAttribute('href', '/runs/100')
    expect(result.parentElement).toHaveFocus()
    expect(bodies).toEqual([{ message: 'What is 17 plus 25?' }])
    expect(screen.queryByText(/does not store texts/)).toBeNull()
  })

  it('leads to the approval of a paused run', async () => {
    const paused = run({
      status: 'AWAITING_APPROVAL',
      finalAnswer: null,
      finishedAt: null,
      steps: [],
      approvals: [approval(FIXED)],
      pendingApprovalIds: [7],
    })
    hub(() => ok(paused), paused)
    await start()
    expect(await screen.findByText('This run waits for a decision')).toBeVisible()
    expect(screen.getAllByRole('link', { name: 'Approval #7' })[0]).toHaveAttribute('href', '/approvals/7')
  })

  it('shows the answer of the start if the hub does not store it', async () => {
    hub(() => ok(run({ steps: [] })), run({ steps: [], finalAnswer: null, inputMessage: null }))
    await start()
    expect(await screen.findByText(/only shown here/)).toBeVisible()
    expect(screen.getByText('17 plus 25 is 42.')).toBeVisible()
  })

  it('explains a run that failed after its start', async () => {
    const failed = run({ status: 'FAILED', errorCode: 'E023', finalAnswer: null, steps: [] })
    hub(() => ok(failed), failed)
    await start()
    expect(await screen.findByText(/rate limit of the model provider was reached/)).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    [409, 'E020', 'The agent is disabled', /was not started/],
    [429, 'E021', 'Too many runs at the same time, please retry later', /this one was not started/],
    [503, 'E022', 'The model provider is not available', /not set up, so the run was not started/],
    [404, 'E015', 'Agent with id 1 not found', /does not exist/],
  ])('explains %i %s, without any doubt whether it started', async (status, code, message, text) => {
    const bodies = hub(() => failure(status, code, message))
    await start()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(text)
    expect(alert).toHaveTextContent(message)
    expect(alert).not.toHaveTextContent('not known whether')
    expect(bodies).toHaveLength(1)
  })

  it.each([
    ['the connection breaks', () => HttpResponse.error()],
    ['a proxy gives up', () => new HttpResponse('<h1>Gateway timeout</h1>', { status: 504 })],
  ])('does not know whether the run started when %s, and does not repeat it', async (_name, answer) => {
    const bodies = hub(answer)
    await start()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('not known whether the hub did it')
    expect(within(alert).getByRole('link')).toHaveAttribute('href', '/runs?agent=1')
    expect(bodies).toHaveLength(1)
  })

  it('counts the characters and stops at the limit of the hub', async () => {
    const bodies = hub(() => ok(run({ steps: [] })))
    server.use(http.get('/api/v1/limits', () => ok(limits(5000))))
    const user = renderApp('/agents/1')
    const field = await screen.findByLabelText('Message to the agent')
    await waitFor(() => expect(field).toHaveAccessibleDescription('0 of at most 5,000 characters.'))
    await start('x'.repeat(5_001), user)
    expect(field).toHaveAccessibleDescription(/This has 5,001\. 5,001 of at most 5,000 characters/)
    expect(field).toBeInvalid()
    expect(field).toHaveFocus()
    expect(bodies).toEqual([])
    await user.clear(field)
    await start('x'.repeat(5_000), user)
    await screen.findByRole('region', { name: 'Result of the run' })
    expect(bodies).toHaveLength(1)
  })

  it.each([
    ['fails', () => failure(500, 'INTERNAL_ERROR', 'An unexpected error occurred')],
    ['is not known to the hub', () => failure(404, 'E001', 'Not found')],
    ['makes no sense', () => ok(limits(0))],
    ['is above its own ceiling', () => ok(limits(32_001))],
    ['is incomplete', () => ok({ runSteps: { configured: 8, ceiling: 25 } })],
    ['is hostile', () => ok({ ...limits(), runMessageChars: { configured: HOSTILE, ceiling: HOSTILE } })],
  ])('uses the highest limit if the request for the limits %s', async (_name, answer) => {
    const bodies = hub(() =>
      failure(400, 'E005', 'Validation failed', [
        { field: 'message', message: 'must be at most 8000 characters' },
      ]),
    )
    let asked = 0
    server.use(
      http.get('/api/v1/limits', () => {
        asked++
        return answer()
      }),
    )
    const user = await start('x'.repeat(32_001))
    await waitFor(() => expect(asked).toBeGreaterThan(0))
    const field = screen.getByLabelText('Message to the agent')
    expect(field).toHaveAccessibleDescription(
      /32,001 of at most 32,000 characters. The hub can be set to less/,
    )
    expect(field).toBeInvalid()
    expect(bodies).toEqual([])

    await user.clear(field)
    await start('x'.repeat(8_001), user)
    await screen.findByRole('alert')
    expect(field).toHaveAccessibleDescription(/must be at most 8000 characters/)
    expect(bodies).toHaveLength(1)
  })

  it('cannot run a disabled agent', async () => {
    hub(never, undefined, agent({ enabled: false }))
    renderApp('/agents/1')
    expect(await screen.findByRole('button', { name: 'Start run' })).toBeDisabled()
  })

  it('can stop waiting, and says that this does not stop the run', async () => {
    hub(never)
    const user = await start()
    expect(await screen.findByText(/does not stop the run/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Stop waiting' }))
    expect(await screen.findByText('You stopped waiting')).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Start run' })).toBeEnabled()
  })

  it('stops waiting when the page is left', async () => {
    hub(never)
    server.use(http.get('/api/v1/approvals', () => HttpResponse.json({ status: 'success', data: [] })))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const user = await start()
    await screen.findByText(/does not stop the run/)
    const signal = fetchSpy.mock.calls.find(([url]) => url === RUNS)?.[1]?.signal
    expect(signal?.aborted).toBe(false)
    await user.click(screen.getByRole('link', { name: 'Approvals' }))
    await waitFor(() => expect(signal?.aborted).toBe(true))
  })

  it('announces the logout after the idle time, which also comes while a run goes on', async () => {
    vi.useFakeTimers({ now: NOW })
    hub(never)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    renderApp('/agents/1')
    const pass = (millis: number) => act(() => vi.advanceTimersByTimeAsync(millis))
    await pass(100)
    fireEvent.change(screen.getByLabelText('Message to the agent'), { target: { value: 'Hello' } })
    fireEvent.submit(screen.getByRole('form', { name: 'Run this agent' }))
    await pass(100)
    const note = screen.getByText(/If you do nothing here for 15 minutes, you are logged out/)
    expect(note).toHaveTextContent('The run goes on in the hub all the same')
    expect(note).toHaveTextContent('look for it in the list of runs')

    await pass(IDLE_MS - 2_000)
    expect(isLoggedIn()).toBe(true)
    await pass(3_000)
    expect(isLoggedIn()).toBe(false)
    expect(fetchSpy.mock.calls.find(([url]) => url === RUNS)?.[1]?.signal?.aborted).toBe(true)
    expect(screen.getByRole('status')).toHaveTextContent('nothing happened for 15 minutes')
    expect(screen.queryByText('Mail agent')).toBeNull()
    expect(document.body.textContent).not.toContain('Hello')
  })
})
