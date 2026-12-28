import { act, screen, waitFor, within } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { NOW, approval, failure, HOSTILE, listedApproval, listOf, VERY_LONG } from '../../test/fixtures'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'

/** Answers with the given function and records the query of each request. */
function hub(answer: (query: URLSearchParams) => ReturnType<typeof listOf>) {
  const queries: URLSearchParams[] = []
  server.use(
    http.get('/api/v1/approvals', ({ request }) => {
      const query = new URL(request.url).searchParams
      queries.push(query)
      return answer(query)
    }),
  )
  return queries
}

describe('approval inbox', () => {
  it('opens with what is pending', async () => {
    const queries = hub(() => listOf([listedApproval()]))
    renderApp('/')
    const row = (await screen.findByRole('link', { name: '#7' })).closest('tr') as HTMLElement
    expect(within(row).getByText('mail.send_email')).toBeVisible()
    expect(await within(row).findByText('Mail agent')).toBeVisible()
    expect(within(row).getByText('Pending')).toBeVisible()
    expect(within(row).getByText(/19 min \d+ s left/)).toBeVisible()
    expect(queries[0]?.toString()).toBe('status=PENDING&sort=expiresAt&page=0&size=20')
    expect(screen.getByText(/^Updated at/)).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Approvals' })).toHaveFocus()
  })

  it('says when nothing is waiting', async () => {
    hub(() => listOf([], 0, 0))
    renderApp('/approvals')
    expect(await screen.findByText('Nothing is waiting for a decision.')).toBeVisible()
  })

  it('filters by status and starts at the first page again', async () => {
    const queries = hub((query) =>
      listOf(
        [query.get('status') === 'DENIED' ? listedApproval({ id: 8, status: 'DENIED' }) : listedApproval()],
        0,
        3,
        50,
      ),
    )
    const user = renderApp('/approvals?status=PENDING&page=2')
    await screen.findByRole('link', { name: '#7' })
    await user.selectOptions(screen.getByLabelText('Status'), 'Denied')
    expect(await screen.findByRole('link', { name: '#8' })).toBeVisible()
    expect(screen.queryByRole('link', { name: '#7' })).toBeNull()
    expect(queries.at(-1)?.get('page')).toBe('0')

    await user.selectOptions(screen.getByLabelText('Status'), 'All')
    await waitFor(() => expect(queries.at(-1)?.has('status')).toBe(false))
  })

  it('goes through the pages', async () => {
    const queries = hub((query) => {
      const page = Number(query.get('page'))
      return listOf([listedApproval({ id: 30 - page })], page, 2, 21)
    })
    const user = renderApp('/approvals')
    expect(await screen.findByText('Page 1 of 2 (21 in total)')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('link', { name: '#29' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    expect(queries.at(-1)?.get('page')).toBe('1')
    expect(window.location.search).toContain('page=2')
  })

  it('offers a way back from a page that is empty by now', async () => {
    hub((query) => (query.get('page') === '0' ? listOf([listedApproval()]) : listOf([], 4, 1, 1)))
    const user = renderApp('/approvals?page=5')
    await user.click(await screen.findByRole('button', { name: 'First page' }))
    expect(await screen.findByRole('link', { name: '#7' })).toBeVisible()
  })

  it('polls every 10 seconds, but not in a hidden tab', async () => {
    vi.useFakeTimers({ now: NOW })
    const queries = hub(() => listOf([listedApproval({ id: 1 + queries.length })]))
    renderApp('/approvals')
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(queries).toHaveLength(1)
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(queries).toHaveLength(2)

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(queries).toHaveLength(2)

    visibility.mockReturnValue('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
      await vi.advanceTimersByTimeAsync(1_000)
    })
    expect(queries).toHaveLength(3)
  })

  it('shows an error with its code and keeps the old list', async () => {
    let broken = false
    hub(() => (broken ? failure(500, 'INTERNAL_ERROR', HOSTILE) : listOf([listedApproval()])))
    const user = renderApp('/approvals')
    await screen.findByRole('link', { name: '#7' })
    broken = true
    await user.click(await screen.findByRole('button', { name: 'Refresh' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('INTERNAL_ERROR')
    expect(alert).toHaveTextContent('<script>window.pwned=1</script>')
    expect(alert).toHaveTextContent('may be outdated')
    expect(document.querySelector('script, img')).toBeNull()
    expect(screen.getByRole('link', { name: '#7' })).toBeVisible()
  })

  it('sorts what is pending by expiry and lets you change that', async () => {
    const queries = hub((query) =>
      listOf(
        (query.get('sort') === 'expiresAt' ? [5, 9] : [9, 5]).map((id) => listedApproval({ id })),
        Number(query.get('page')),
        3,
        50,
      ),
    )
    const shown = () => screen.getAllByRole('link', { name: /^#/ }).map((link) => link.textContent)
    const user = renderApp('/approvals')
    expect(await screen.findByText(/^Expires soonest first\./)).toBeVisible()
    expect(screen.getByLabelText('Sort by')).toHaveValue('expiresAt')
    expect(shown()).toEqual(['#5', '#9'])

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(queries.at(-1)?.get('page')).toBe('1'))
    expect(queries.at(-1)?.get('sort')).toBe('expiresAt')

    await user.selectOptions(screen.getByLabelText('Sort by'), 'Newest first')
    expect(await screen.findByText(/^Newest first\./)).toBeVisible()
    expect(shown()).toEqual(['#9', '#5'])
    expect(queries.at(-1)?.toString()).toBe('status=PENDING&sort=requestedAt&page=0&size=20')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(queries.at(-1)?.get('page')).toBe('1'))
    expect(queries.at(-1)?.get('sort')).toBe('requestedAt')
  })

  it.each(['Approved', 'Denied', 'Expired', 'Cancelled', 'All'])(
    'goes back to newest first for the status %s',
    async (status) => {
      const queries = hub(() => listOf([listedApproval()]))
      const user = renderApp('/approvals')
      await screen.findByText(/^Expires soonest first\./)
      await user.selectOptions(screen.getByLabelText('Status'), status)
      expect(await screen.findByText(/^Newest first\./)).toBeVisible()
      expect(queries.at(-1)?.get('sort')).toBe('requestedAt')

      await user.selectOptions(screen.getByLabelText('Sort by'), 'Expires soonest')
      await waitFor(() => expect(queries.at(-1)?.get('sort')).toBe('expiresAt'))
      await user.selectOptions(screen.getByLabelText('Status'), 'Pending')
      await user.selectOptions(screen.getByLabelText('Status'), status)
      await waitFor(() => expect(queries.at(-1)?.get('sort')).toBe('requestedAt'))
    },
  )

  it('claims no order if an older hub may have ignored the sort', async () => {
    // It does not send agentName in this list.
    hub(() => listOf([approval({ id: 9 }), approval({ id: 5 })]))
    renderApp('/approvals')
    expect(await screen.findByText(/^The order is unknown/)).toBeVisible()
    expect(screen.queryByText(/soonest first\.|Newest first\./)).toBeNull()
    expect(screen.getAllByText('Agent #1')).toHaveLength(2)
  })

  it('shows the name of a deleted agent without asking for the agents', async () => {
    // A request for the agents would fail this test, because nothing answers it.
    hub(() => listOf([listedApproval({ agentId: 5, agentName: 'Deleted agent' })]))
    renderApp('/approvals')
    expect(await screen.findByText('Deleted agent')).toBeVisible()
  })

  it.each([
    'status=%3Cscript%3Ewindow.pwned%3D1%3C%2Fscript%3E',
    'status=constructor',
    'sort=__proto__',
    'sort=id%26size%3D1',
    'page=-1',
    'page=99999999999999',
    'size=101',
    'size=0',
  ])('ignores the parameter %s', async (search) => {
    const queries = hub(() => listOf([listedApproval()]))
    renderApp(`/approvals?${search}`)
    await screen.findByRole('link', { name: '#7' })
    expect(queries[0]?.toString()).toBe('status=PENDING&sort=expiresAt&page=0&size=20')
    expect(screen.getByText('A part of the address was not valid and is ignored.')).toBeVisible()
    expect(document.querySelector('script, img')).toBeNull()
    expect(document.body.textContent).not.toContain('pwned')
  })

  it('shows hostile names as text', async () => {
    hub(() =>
      listOf([
        listedApproval({ toolName: HOSTILE, agentName: HOSTILE }),
        listedApproval({ id: 8, agentName: VERY_LONG }),
      ]),
    )
    renderApp('/approvals')
    await screen.findByRole('link', { name: '#7' })
    expect(screen.getAllByText('U+202E')).toHaveLength(2)
    expect(document.body.textContent).not.toContain('\u202E')
    // The whole name is there, and the style sheet cuts it to two lines.
    expect(screen.getByText(VERY_LONG).closest('td')).toHaveClass('excerpt')
    expect(document.querySelector('script, img')).toBeNull()
    expect(window).not.toHaveProperty('pwned')
  })
})
