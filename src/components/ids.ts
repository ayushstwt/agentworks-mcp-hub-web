/** An id or number from the address bar, or null if it is something else. */
export function parseId(value: string | null | undefined): number | null {
  return value != null && /^[1-9]\d{0,14}$/.test(value) ? Number(value) : null
}

/** People count pages from 1, the API from 0. */
export function parsePage(value: string | null): number {
  return (parseId(value) ?? 1) - 1
}
