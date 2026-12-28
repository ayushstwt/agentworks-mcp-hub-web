import { credentials, endSession } from '../auth/session'
import { ApiError } from './errors'
import { rawText, type Envelope } from './types'

const TIMEOUT_MS = 30_000

export type ApiPath = `/api/v1/${string}`

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  /** For calls in which the hub itself waits for somebody else. */
  timeoutMs?: number
}

export interface Page {
  /** Starts at 0, like in the API. */
  number: number
  totalPages: number
  totalItems: number
}

export interface Result {
  data: unknown
  page: Page | null
  /** Add this to the clock of this computer to get the clock of the hub. */
  clockOffsetMs: number
}

/** Sends a request with the key of the session. If the hub does not accept the key any more, the session ends. */
export async function request(path: ApiPath, options: Options = {}): Promise<Result> {
  const session = credentials()
  if (session === null) {
    throw new ApiError('http', { status: 401 })
  }
  const signals = options.signal ? [session.signal, options.signal] : [session.signal]
  try {
    return await send(path, session.key, { ...options, signal: AbortSignal.any(signals) })
  } catch (error) {
    // A late answer to an older key must not end the session of a newer one.
    if (error instanceof ApiError && error.status === 401 && !session.signal.aborted) {
      endSession('unauthorized')
    }
    throw error
  }
}

/** Asks the hub whether it accepts a key, before the key becomes the session. */
export async function verifyKey(key: string): Promise<void> {
  await send('/api/v1/approvals?status=PENDING&size=1', key, {})
}

async function send(
  path: ApiPath,
  key: string,
  { method = 'GET', body, signal, timeoutMs = TIMEOUT_MS }: Options,
): Promise<Result> {
  const timeout = AbortSignal.timeout(timeoutMs)
  let response: Response
  let text: string
  try {
    response = await fetch(path, {
      method,
      headers: {
        Accept: 'application/json',
        'X-Admin-Key': key,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
    text = await response.text()
  } catch {
    // The original error is dropped on purpose: some browsers put parts of the request into it.
    throw new ApiError('network')
  }
  if (response.status === 204) {
    // The answer to a deletion. It has no body.
    return { data: null, page: null, clockOffsetMs: 0 }
  }
  const envelope = parse(text)
  if (envelope === null) {
    // For example the error page of a proxy that does not reach the hub.
    throw response.status === 401
      ? new ApiError('http', { status: 401 })
      : new ApiError(response.ok ? 'invalid' : 'network', { status: response.status })
  }
  if (!response.ok) {
    throw new ApiError('http', {
      status: response.status,
      ...(envelope.errorCode && { code: rawText(envelope.errorCode) }),
      serverMessage: envelope.message ?? null,
      fieldErrors: Array.isArray(envelope.errors) ? envelope.errors : [],
    })
  }
  return { data: envelope.data, page: pageOf(envelope), clockOffsetMs: clockOffset(envelope.timestamp) }
}

function parse(text: string): Envelope | null {
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' && value !== null && 'status' in value ? (value as Envelope) : null
  } catch {
    return null
  }
}

function pageOf({ metadata }: Envelope): Page | null {
  return metadata
    ? {
        number: metadata.currentPage ?? 0,
        totalPages: metadata.totalPages ?? 0,
        totalItems: metadata.totalItems ?? 0,
      }
    : null
}

function clockOffset(timestamp: unknown): number {
  const serverTime = typeof timestamp === 'string' ? Date.parse(timestamp) : NaN
  return Number.isNaN(serverTime) ? 0 : serverTime - Date.now()
}

/** Makes sure that the fields the UI relies on are there. */
export function checked<T>(value: unknown, fields: readonly string[]): T {
  if (typeof value !== 'object' || value === null) {
    throw new ApiError('invalid')
  }
  const object = value as Record<string, unknown>
  if (fields.some((field) => object[field] === undefined || object[field] === null)) {
    throw new ApiError('invalid')
  }
  return value as T
}

export function checkedList<T>(value: unknown, fields: readonly string[]): T[] {
  if (!Array.isArray(value)) {
    throw new ApiError('invalid')
  }
  return value.map((item) => checked<T>(item, fields))
}
