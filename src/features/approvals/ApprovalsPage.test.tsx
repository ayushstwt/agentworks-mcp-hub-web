import { act, screen, waitFor, within } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { agentsHandler, approval, failure, HOSTILE, listOf } from '../../test/fixtures'
import { renderApp } from '../../test/render'
import { server } from '../../test/server'

/** Answers with the given function and records the query of each request. */
function hub(answer: (query: URLSearchParams) => ReturnType<typeof listOf>) {
  const queries: URLSearchParams[] = []
  server.use(
    agentsHandler(),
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
    const queries = hub(() => listOf([approval()]))
    renderApp('/')
    const row = (await screen.findByRole('link', { name: '#7' })).closest('tr') as HTMLElement
    expect(within(row).getByText('mail.send_email')).toBeVisible()
    expect(await within(row).findByText('Mail agent')).toBeVisible()
    expect(within(row).getByText('Pending')).toBeVisible()
    expect(within(row).getByText(/19 min \d+ s left/)).toBeVisible()
    expect(queries[0]?.get('status')).toBe('PENDING')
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
        [query.get('status') === 'DENIED' ? approval({ id: 8, status: 'DENIED' }) : approval()],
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
      return listOf([approval({ id: 30 - page })], page, 2, 21)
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
    hub((query) => (query.get('page') === '0' ? listOf([approval()]) : listOf([], 4, 1, 1)))
    const user = renderApp('/approvals?page=5')
    await user.click(await screen.findByRole('button', { name: 'First page' }))
    expect(await screen.findByRole('link', { name: '#7' })).toBeVisible()
  })

  it('polls every 10 seconds, but not in a hidden tab', async () => {
    vi.useFakeTimers()
    const queries = hub(() => listOf([approval({ id: 1 + queries.length })]))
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
    hub(() => (broken ? failure(500, 'INTERNAL_ERROR', HOSTILE) : listOf([approval()])))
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

  it('shows hostile names as text', async () => {
    server.use(
      agentsHandler({ id: 1, name: HOSTILE }),
      http.get('/api/v1/approvals', () => listOf([approval({ toolName: HOSTILE })])),
    )
    renderApp('/approvals')
    await screen.findByRole('link', { name: '#7' })
    await waitFor(() => expect(screen.getAllByText('U+202E')).toHaveLength(2))
    expect(document.querySelector('script, img')).toBeNull()
    expect(window).not.toHaveProperty('pwned')
  })
})
