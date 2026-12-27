import { formatTime } from './format'

interface Props {
  updatedAt: number
  fetching: boolean
  onRefresh: () => void
}

export function RefreshBar({ updatedAt, fetching, onRefresh }: Props) {
  return (
    <div className="actions">
      <span className="hint">
        {updatedAt === 0 ? 'Not loaded yet' : `Updated at ${formatTime(updatedAt)}`}
      </span>
      <button type="button" disabled={fetching} onClick={onRefresh}>
        {fetching ? 'Refreshing…' : 'Refresh'}
      </button>
    </div>
  )
}
