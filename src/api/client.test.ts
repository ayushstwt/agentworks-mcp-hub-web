import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { credentials, isLoggedIn, lastEndReason, startSession } from '../auth/session'
import { failure, ok, TEST_KEY, unauthorized } from '../test/fixtures'
import { server } from '../test/server'
import { checked, request } from './client'
import { ApiError } from './errors'

const PATH = '/api/v1/runs/1'

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  )
  if (!(error instanceof ApiError)) {
    throw new Error('Expected an ApiError')
  }
  return error
}

describe('request', () => {
  it('sends the key as a header and unwraps the envelope', async () => {
    server.use(http.get(PATH, () => ok({ id: 1 })))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    startSession(TEST_KEY, false)
    const result = await request(PATH)
    expect(result.data).toEqual({ id: 1 })
    expect(result.page).toBeNull()
    expect(fetchSpy).toHaveBeenCalledExactlyOnceWith(
      PATH,
      expect.objectContaining({ credentials: 'omit', redirect: 'error', cache: 'no-store' }),
    )
    expect(new Headers(fetchSpy.mock.calls[0]?.[1]?.headers).get('X-Admin-Key')).toBe(TEST_KEY)
  })

  it('measures how far the clock of the hub is ahead', async () => {
    server.use(http.get(PATH, () => ok({}, new Date(Date.now() + 3_600_000).toISOString())))
    startSession(TEST_KEY, false)
    const { clockOffsetMs } = await request(PATH)
    expect(Math.abs(clockOffsetMs - 3_600_000)).toBeLessThan(5_000)
  })

  it('throws the code, the message and the fields of an error', async () => {
    server.use(
      http.get(PATH, () =>
        failure(400, 'E005', 'Validation failed', [{ field: 'size', message: 'too big' }]),
      ),
    )
    startSession(TEST_KEY, false)
    const error = await errorOf(request(PATH))
    expect(error).toMatchObject({
      kind: 'http',
      status: 400,
      code: 'E005',
      serverMessage: 'Validation failed',
    })
    expect(error.fieldErrors).toEqual([{ field: 'size', message: 'too big' }])
    // Tools log this one, so it has nothing of the server in it.
    expect(error.message).toBe('Request failed (http 400)')
  })

  it.each([
    ['a failed connection', () => HttpResponse.error(), 'network'],
    ['the error page of a proxy', () => new HttpResponse('<h1>Bad gateway</h1>', { status: 502 }), 'network'],
    ['a page instead of an answer', () => new HttpResponse('<html></html>'), 'invalid'],
  ])('recognizes %s', async (_name, answer, kind) => {
    server.use(http.get(PATH, answer))
    startSession(TEST_KEY, false)
    const error = await errorOf(request(PATH))
    expect(error.kind).toBe(kind)
    expect(isLoggedIn()).toBe(true)
  })

  it('never puts the key into an error', async () => {
    server.use(http.get(PATH, () => HttpResponse.error()))
    startSession(TEST_KEY, false)
    const error = await errorOf(request(PATH))
    expect(JSON.stringify(error) + String(error) + (error.stack ?? '') + String(error.cause)).not.toContain(
      TEST_KEY,
    )
  })

  it('ends the session when the key is refused', async () => {
    server.use(http.get(PATH, unauthorized))
    startSession(TEST_KEY, true)
    await errorOf(request(PATH))
    expect(credentials()).toBeNull()
    expect(sessionStorage).toHaveLength(0)
    expect(lastEndReason()).toBe('unauthorized')
  })

  it('does not end a newer session because of a late answer to an old key', async () => {
    let arrived = () => {}
    let answer = () => {}
    const received = new Promise<void>((resolve) => (arrived = resolve))
    const released = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.get(PATH, async () => {
        arrived()
        await released
        return unauthorized()
      }),
    )
    startSession('old-key', false)
    const late = errorOf(request(PATH))
    await received
    startSession('new-key', false)
    answer()
    await late
    expect(credentials()?.key).toBe('new-key')
  })

  it('accepts the empty answer to a deletion', async () => {
    server.use(http.delete(PATH, () => new HttpResponse(null, { status: 204 })))
    startSession(TEST_KEY, false)
    expect((await request(PATH, { method: 'DELETE' })).data).toBeNull()
  })

  it('sends changes with PUT', async () => {
    server.use(http.put(PATH, async ({ request: sent }) => ok(await sent.json())))
    startSession(TEST_KEY, false)
    expect((await request(PATH, { method: 'PUT', body: { a: 1 } })).data).toEqual({ a: 1 })
  })

  it('waits 30 seconds, or as long as a call needs', async () => {
    server.use(http.get(PATH, () => ok({})))
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    startSession(TEST_KEY, false)
    await request(PATH)
    await request(PATH, { timeoutMs: 120_000 })
    expect(timeout.mock.calls).toEqual([[30_000], [120_000]])
  })

  it('sends nothing without a session', async () => {
    const error = await errorOf(request(PATH))
    expect(error.status).toBe(401)
  })
})

describe('checked', () => {
  it('refuses an answer without a field that the UI needs', () => {
    expect(() => checked({ id: 1, status: null }, ['id', 'status'])).toThrow(ApiError)
    expect(() => checked(null, [])).toThrow(ApiError)
    expect(checked({ id: 0, status: false }, ['id', 'status'])).toEqual({ id: 0, status: false })
  })
})
