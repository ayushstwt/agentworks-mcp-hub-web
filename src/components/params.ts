/*
 * Anybody can write an address and send it to an admin. So every parameter is checked before it is used, and one
 * that is not valid is left out. It is never shown.
 */

export const DEFAULT_PAGE_SIZE = 20
const MAX_PAGE_SIZE = 100
/** Far more than anybody opens, and small enough for the numbers that the hub calculates with. */
const MAX_PAGE = 1_000_000

/** An id or number from the address bar, or null if it is something else. */
export function parseId(value: string | null | undefined): number | null {
  return value != null && /^[1-9]\d{0,14}$/.test(value) ? Number(value) : null
}

/** People count pages from 1, the API from 0. */
export function parsePage(value: string): number | null {
  const page = parseId(value)
  return page !== null && page <= MAX_PAGE ? page - 1 : null
}

export function parseSize(value: string): number | null {
  const size = parseId(value)
  return size !== null && size <= MAX_PAGE_SIZE ? size : null
}

/** A day that exists, as YYYY-MM-DD and in the years that the hub accepts. */
export function parseDay(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1970') {
    return null
  }
  const time = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value) ? value : null
}

/** Accepts only the keys of an object. */
export function oneOf<T extends object>(allowed: T): (value: string) => keyof T | null {
  return (value) => (Object.hasOwn(allowed, value) ? (value as keyof T) : null)
}

/** Reads parameters and remembers whether one was not valid. */
export class ParamReader {
  readonly #params: URLSearchParams
  ignored = false

  constructor(params: URLSearchParams) {
    this.#params = params
  }

  read<T>(name: string, parse: (value: string) => T | null): T | null {
    const value = this.#params.get(name)
    const parsed = value === null ? null : parse(value)
    if (value !== null && parsed === null) {
      this.ignored = true
    }
    return parsed
  }

  paging(): Paging {
    return {
      page: this.read('page', parsePage) ?? 0,
      size: this.read('size', parseSize) ?? DEFAULT_PAGE_SIZE,
    }
  }
}

export interface Paging {
  /** Starts at 0. */
  page: number
  size: number
}

/** For the address. The defaults are left out. */
export function pagingParams({ page, size }: Paging): Record<string, string> {
  return {
    ...(page > 0 && { page: String(page + 1) }),
    ...(size !== DEFAULT_PAGE_SIZE && { size: String(size) }),
  }
}
