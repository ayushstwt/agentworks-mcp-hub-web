import { act, screen, waitFor, within } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { agentsHandler, approval, failure, HOSTILE, listOf, ok, run, step } from '../../test/fixtures'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'

describe('run list', () => {
  it('asks for an agent first and then lists its runs', async () => {
    server.use(
      agentsHandler({ id: 1, name: 'Mail agent' }, { id: 2, name: 'Bad\u202Eagent' }),
      http.get('/api/v1/agents/1/runs', () =>
        listOf([run(), run({ id: 99, status: 'FAILED', errorCode: 'E024' })]),
      ),
    )
    const user = renderApp('/runs')
    expect(await screen.findByRole('option', { name: 'Bad[U+202E]agent' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    await user.selectOptions(screen.getByLabelText('Agent'), 'Mail agent')
    const row = (await screen.findByRole('link', { name: '#99' })).closest('tr') as HTMLElement
    expect(within(row).getByText('Failed')).toBeVisible()
    expect(within(row).getByText('E024')).toBeVisible()
    expect(screen.getByRole('link', { name: '#100' })).toHaveAttribute('href', '/runs/100')
  })

  it('goes through the pages', async () => {
    server.use(
      agentsHandler(),
      http.get('/api/v1/agents/1/runs', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page'))
        return listOf([run({ id: 100 - page })], page, 2, 21)
      }),
    )
    const user = renderApp('/runs?agent=1')
    await screen.findByRole('link', { name: '#100' })
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('link', { name: '#99' })).toBeVisible()
  })

  it('explains a deleted agent', async () => {
    server.use(
      agentsHandler(),
      http.get('/api/v1/agents/5/runs', () => failure(404, 'E015', 'Agent with id 5 not found')),
    )
    renderApp('/runs?agent=5')
    expect(await screen.findByRole('alert')).toHaveTextContent('This agent does not exist')
  })
})

describe('run detail', () => {
  it('shows the status, the numbers and the trace with its approvals', async () => {
    server.use(
      agentsHandler(),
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
    expect(await screen.findByText('Mail agent')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Cancel run…' })).toBeNull()
  })

  it('does not guess when a step could belong to several approvals', async () => {
    server.use(
      agentsHandler(),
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
      agentsHandler({ id: 1, name: HOSTILE }),
      http.get('/api/v1/runs/100', () =>
        ok(
          run({
            inputMessage: HOSTILE,
            finalAnswer: HOSTILE,
            errorCode: HOSTILE,
            steps: [step({ type: 'TOOL_CALL', toolName: HOSTILE, arguments: HOSTILE, result: HOSTILE })],
          }),
        ),
      ),
    )
    renderApp('/runs/100')
    // The name of the agent comes with a request of its own.
    await waitFor(() => expect(screen.getAllByText('U+202E')).toHaveLength(7))
    expect(document.querySelector('script, img')).toBeNull()
    expect(document.body.textContent).not.toContain('\u202E')
    expect(window).not.toHaveProperty('pwned')
  })

  it('polls while the run goes on and stops when it is over', async () => {
    vi.useFakeTimers()
    let requests = 0
    server.use(
      agentsHandler(),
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
      agentsHandler(),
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
