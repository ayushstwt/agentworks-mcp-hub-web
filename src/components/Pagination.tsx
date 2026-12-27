import type { Page } from '../api/client'

interface Props {
  page: Page
  /** Starts at 0. */
  current: number
  onChange: (page: number) => void
}

export function Pagination({ page, current, onChange }: Props) {
  if (page.totalPages <= 1 && current === 0) {
    return null
  }
  return (
    <nav aria-label="Pages" className="actions">
      <button type="button" disabled={current === 0} onClick={() => onChange(current - 1)}>
        Previous
      </button>
      <span>
        Page {current + 1} of {Math.max(page.totalPages, 1)} ({page.totalItems} in total)
      </span>
      <button type="button" disabled={current + 1 >= page.totalPages} onClick={() => onChange(current + 1)}>
        Next
      </button>
      {current >= Math.max(page.totalPages, 1) && (
        <button type="button" onClick={() => onChange(0)}>
          First page
        </button>
      )}
    </nav>
  )
}
