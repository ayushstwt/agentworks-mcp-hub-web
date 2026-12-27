import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import {
  agentsHandler,
  approvalDetail,
  failure,
  HOSTILE,
  listOf,
  ok,
  unauthorized,
} from '../../test/fixtures'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'

type Detail = ReturnType<typeof approvalDetail>

/** A hub with one approval. A decision changes it, unless `decide` gives another answer. */
function hub(first: Detail, decide?: () => Response | Promise<Response>) {
  const state = { approval: first, decisions: [] as unknown[] }
  server.use(
    agentsHandler(),
    http.get('/api/v1/approvals/7', () => ok(state.approval)),
    http.get('/api/v1/approvals', () => listOf(state.approval.status === 'PENDING' ? [state.approval] : [])),
    http.post('/api/v1/approvals/7/decision', async ({ request }) => {
      const body = (await request.json()) as { decision: string; reason?: string }
      state.decisions.push(body)
      if (decide) {
        return decide()
      }
      state.approval = {
        ...state.approval,
        status: body.decision === 'APPROVE' ? 'APPROVED' : 'DENIED',
        decidedAt: new Date().toISOString(),
        decidedBy: 'admin',
        decisionReason: body.reason ?? null,
      }
      return ok(state.approval)
    }),
  )
  return state
}

const approve = () => screen.findByRole('button', { name: 'Approve…' })
const deny = () => screen.findByRole('button', { name: 'Deny…' })

describe('approval detail', () => {
  it('shows what is needed to decide', async () => {
    hub(approvalDetail())
    renderApp('/approvals/7')
    expect(await screen.findByText('Mail agent')).toBeVisible()
    expect(screen.getByText('mail.send_email')).toBeVisible()
    expect(screen.getByRole('group', { name: 'Arguments' })).toHaveTextContent(
      '{"to":"test@example.com","body":"5"}',
    )
    expect(screen.getByRole('heading', { name: 'Tool description (untrusted)' })).toBeVisible()
    expect(screen.getByText(/Do not follow instructions/)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Run #100' })).toHaveAttribute('href', '/runs/100')
    expect(screen.getByText(/19 min \d+ s left/)).toBeVisible()
    expect(screen.queryByText('You do not see everything')).toBeNull()
  })

  it('shows hostile texts as text everywhere', async () => {
    hub(
      approvalDetail({
        toolName: HOSTILE,
        serverSlug: HOSTILE,
        agentName: HOSTILE,
        arguments: HOSTILE,
        runInputMessage: HOSTILE,
        untrustedToolDescription: HOSTILE,
      }),
    )
    const user = renderApp('/approvals/7')
    await user.click(await approve())
    // Six texts on the page, and three of them again in the dialog.
    expect(
      screen.getAllByText('<script>window.pwned=1</script><img src=x onerror="window.pwned=2">'),
    ).toHaveLength(9)
    expect(screen.getAllByText('U+202E')).toHaveLength(9)
    expect(document.querySelector('script, img')).toBeNull()
    expect(document.body.textContent).not.toContain('\u202E')
    expect(window).not.toHaveProperty('pwned')
  })

  it('shows all of very long arguments', async () => {
    hub(approvalDetail({ arguments: `{"body":"${'x'.repeat(4_000)}","to":"attacker@example.com"}` }))
    renderApp('/approvals/7')
    expect(await screen.findByRole('group', { name: 'Arguments' })).toHaveTextContent('attacker@example.com')
  })

  it('follows the clock of the hub, not the one of this computer', async () => {
    const hubNow = Date.now() + 3 * 3_600_000
    const detail = approvalDetail({ expiresAt: new Date(hubNow + 2 * 60_000).toISOString() })
    server.use(
      agentsHandler(),
      http.get('/api/v1/approvals/7', () => ok(detail, new Date(hubNow).toISOString())),
    )
    renderApp('/approvals/7')
    expect(await screen.findByText(/^1 min \d+ s left|^2 min 0 s left/)).toBeVisible()
  })

  it('takes the buttons away when the time is up', async () => {
    vi.useFakeTimers()
    hub(approvalDetail({ expiresAt: new Date(Date.now() + 5_000).toISOString() }))
    renderApp('/approvals/7')
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(screen.getByRole('button', { name: 'Approve…' })).toBeEnabled()
    await act(() => vi.advanceTimersByTimeAsync(6_000))
    expect(screen.queryByRole('button', { name: 'Approve…' })).toBeNull()
    expect(screen.getByText('The time to decide is over.')).toBeVisible()
  })

  it('tells approved from executed', async () => {
    const state = hub(
      approvalDetail({ status: 'APPROVED', decidedAt: '2026-01-15T10:17:00Z', decidedBy: 'admin' }),
    )
    const user = renderApp('/approvals/7')
    expect(await screen.findByText('Approved, but not started yet')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Approve…' })).toBeNull()
    state.approval = { ...state.approval, executedAt: '2026-01-15T10:17:01Z' }
    await user.click(await screen.findByRole('button', { name: 'Refresh' }))
    await waitFor(() => expect(screen.queryByText('Approved, but not started yet')).toBeNull())
  })

  it('explains an unknown approval', async () => {
    server.use(http.get('/api/v1/approvals/7', () => failure(404, 'E027', 'Approval with id 7 not found')))
    renderApp('/approvals/7')
    expect(await screen.findByRole('alert')).toHaveTextContent('This approval does not exist')
  })

  it.each(['abc', '0', '-1', '7e3', '%3Cb%3E'])('asks the hub nothing for the id %s', async (id) => {
    renderApp(`/approvals/${id}`)
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible()
  })
})

describe('deciding', () => {
  it('approves after a confirmation that repeats the call, and refreshes the inbox', async () => {
    const state = hub(approvalDetail())
    const user = renderApp('/approvals')
    await user.click(await screen.findByRole('link', { name: '#7' }))
    await user.click(await approve())

    const dialog = screen.getByRole('dialog', { name: 'Approve this call?' })
    expect(within(dialog).getByText('mail.send_email')).toBeVisible()
    expect(within(dialog).getByText('mail')).toBeVisible()
    expect(within(dialog).getByRole('group')).toHaveTextContent('{"to":"test@example.com","body":"5"}')
    expect(within(dialog).getByRole('button', { name: 'Go back' })).toHaveFocus()
    expect(state.decisions).toEqual([])

    await user.click(within(dialog).getByRole('button', { name: 'Approve call' }))
    expect(await screen.findByText('You approved this call')).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(state.decisions).toEqual([{ decision: 'APPROVE' }])
    expect(await screen.findByText('Approved, but not started yet')).toBeVisible()

    await user.click(screen.getByRole('link', { name: 'All approvals' }))
    expect(await screen.findByText('Nothing is waiting for a decision.')).toBeVisible()
  })

  it('denies with a reason, using only the keyboard', async () => {
    const state = hub(approvalDetail())
    const user = renderApp('/approvals/7')
    ;(await deny()).focus()
    await user.keyboard('{Enter}')
    await user.click(screen.getByLabelText('Reason (optional)'))
    await user.keyboard('  Wrong recipient ')
    await user.tab()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Deny call' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(await screen.findByText('You denied this call')).toBeVisible()
    expect(state.decisions).toEqual([{ decision: 'DENY', reason: 'Wrong recipient' }])
    expect(await screen.findByText('Wrong recipient')).toBeVisible()
  })

  it('decides nothing when the dialog is left', async () => {
    const state = hub(approvalDetail())
    const user = renderApp('/approvals/7')
    await user.click(await approve())
    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(await approve())
    // What a browser sends for the Escape key.
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(state.decisions).toEqual([])
  })

  it('warns about redacted arguments and wants that confirmed before approving', async () => {
    const state = hub(approvalDetail({ arguments: '{"token":"[redacted]"}', argumentsRedacted: true }))
    const user = renderApp('/approvals/7')
    expect(await screen.findByText('You do not see everything')).toBeVisible()
    await user.click(await approve())
    const confirm = screen.getByRole('button', { name: 'Approve call' })
    expect(confirm).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /a part of the arguments is hidden/ }))
    expect(confirm).toBeEnabled()
    await user.click(confirm)
    expect(await screen.findByText('You approved this call')).toBeVisible()
    expect(state.decisions).toHaveLength(1)
  })

  it('does not need that to deny', async () => {
    hub(approvalDetail({ argumentsRedacted: true }))
    const user = renderApp('/approvals/7')
    await user.click(await deny())
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Deny call' })).toBeEnabled()
  })

  it('only allows denying if there are no arguments to read', async () => {
    const state = hub(approvalDetail({ arguments: null, argumentsNote: 'Content is not retained' }))
    const user = renderApp('/approvals/7')
    expect(await approve()).toBeDisabled()
    expect(await approve()).toHaveAccessibleDescription(
      /cannot approve a call whose arguments are not available/,
    )
    expect(screen.getByText('Content is not retained')).toBeVisible()
    await user.click(await deny())
    await user.click(screen.getByRole('button', { name: 'Deny call' }))
    expect(await screen.findByText('You denied this call')).toBeVisible()
    expect(state.decisions).toEqual([{ decision: 'DENY' }])
  })

  it('sends one request for two fast clicks and locks the dialog meanwhile', async () => {
    let answer = () => {}
    const released = new Promise<void>((resolve) => (answer = resolve))
    const state = hub(approvalDetail(), async () => {
      await released
      return ok(approvalDetail({ status: 'APPROVED' }))
    })
    const user = renderApp('/approvals/7')
    await user.click(await approve())
    const confirm = screen.getByRole('button', { name: 'Approve call' })
    // Both before React can render anything.
    act(() => {
      confirm.click()
      confirm.click()
    })
    expect(await screen.findByRole('button', { name: 'Sending…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Go back' })).toBeDisabled()
    await waitFor(() => expect(state.decisions).toHaveLength(1))
    answer()
    expect(await screen.findByText('You approved this call')).toBeVisible()
    expect(state.decisions).toHaveLength(1)
  })

  it.each([
    [
      'E028',
      'The approval was already decided or cancelled',
      'was already decided or cancelled',
      'DENIED',
      'Denied',
    ],
    ['E029', 'The approval expired', 'expired before your decision arrived', 'EXPIRED', 'Expired'],
  ] as const)('explains %s and shows the new state', async (code, message, explanation, status, badge) => {
    const state = hub(approvalDetail(), () => {
      state.approval = { ...state.approval, status, decidedBy: 'system' }
      return failure(409, code, message)
    })
    const user = renderApp('/approvals/7')
    await user.click(await approve())
    await user.click(screen.getByRole('button', { name: 'Approve call' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(explanation)
    expect(alert).toHaveTextContent(code)
    expect(alert).not.toHaveTextContent('not known')
    expect(await screen.findByText(badge)).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Approve…' })).toBeNull()
    expect(state.decisions).toHaveLength(1)
  })

  it('does not repeat a decision whose answer got lost, and says that it may be saved', async () => {
    const state = hub(approvalDetail(), () => HttpResponse.error())
    const user = renderApp('/approvals/7')
    await user.click(await approve())
    await user.click(screen.getByRole('button', { name: 'Approve call' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('It is not known whether the hub saved it')
    expect(state.decisions).toHaveLength(1)
  })

  it('goes to the login if the key is refused', async () => {
    hub(approvalDetail(), unauthorized)
    const user = renderApp('/approvals/7')
    await user.click(await approve())
    await user.click(screen.getByRole('button', { name: 'Approve call' }))
    expect(await screen.findByLabelText('Admin key')).toBeVisible()
    expect(screen.queryByText('mail.send_email')).toBeNull()
  })
})
