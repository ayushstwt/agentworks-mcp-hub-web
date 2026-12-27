import type { FieldError, Untrusted } from './types'

/**
 * - `http`: the hub answered with an error
 * - `network`: there was no answer of the hub, so a change may or may not have happened
 * - `invalid`: the answer was not what the API promises
 */
export type ApiErrorKind = 'http' | 'network' | 'invalid'

interface Details {
  status?: number
  code?: string
  serverMessage?: Untrusted | null
  fieldErrors?: FieldError[]
}

/** Never holds the request or its headers. The server's text is kept apart from `message`, which tools may log. */
export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status: number | undefined
  /** Like E028. Empty if the hub sent none. */
  readonly code: string | undefined
  readonly serverMessage: Untrusted | null
  readonly fieldErrors: FieldError[]

  constructor(kind: ApiErrorKind, details: Details = {}) {
    super(`Request failed (${kind}${details.status === undefined ? '' : ` ${details.status}`})`)
    this.name = 'ApiError'
    this.kind = kind
    this.status = details.status
    this.code = details.code
    this.serverMessage = details.serverMessage ?? null
    this.fieldErrors = details.fieldErrors ?? []
  }
}

export function hasCode(error: unknown, code: string): boolean {
  return error instanceof ApiError && error.code === code
}
