import { useState, type SyntheticEvent } from 'react'
import type { RunFilters } from '../../api/queries'
import { useLimits } from '../../api/useLimits'
import { parseDay } from '../../components/params'

interface Props {
  days: RunFilters['days']
  onChange: (days: RunFilters['days']) => void
}

const DAY_MS = 24 * 60 * 60_000

/** Both days included, as the hub counts. */
const daysIn = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS + 1

/** Only applies complete ranges, so that a half typed date is no filter. */
export function DayFilter({ days, onChange }: Props) {
  const { dateRangeDays } = useLimits()
  const [from, setFrom] = useState(days?.from ?? '')
  const [to, setTo] = useState(days?.to ?? '')
  const [problem, setProblem] = useState<string | null>(null)

  function apply(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    // The browser gives an empty text for a date that is only half filled in, but calls it invalid.
    if (!event.currentTarget.checkValidity()) {
      setProblem('Enter complete dates from 1970 on.')
    } else if (from === '' && to === '') {
      setProblem(null)
      onChange(null)
    } else if (parseDay(from) === null || parseDay(to) === null) {
      setProblem('Enter both days.')
    } else if (from > to) {
      setProblem('The first day must not be after the last day.')
    } else if (daysIn(from, to) > dateRangeDays) {
      setProblem(
        `At most ${dateRangeDays} days are allowed, both included. These are ${daysIn(from, to).toLocaleString('en')}.`,
      )
    } else {
      setProblem(null)
      onChange({ from, to })
    }
  }

  const field = {
    type: 'date',
    min: '1970-01-01',
    max: '9999-12-31',
    'aria-invalid': problem !== null,
    'aria-describedby': problem === null ? 'days-hint' : 'days-problem days-hint',
  }
  return (
    <form noValidate onSubmit={apply}>
      <div className="filters">
        <div>
          <label htmlFor="from">First day (UTC)</label>
          <input id="from" {...field} value={from} onChange={(event) => setFrom(event.target.value)} />
        </div>
        <div>
          <label htmlFor="to">Last day (UTC)</label>
          <input id="to" {...field} value={to} onChange={(event) => setTo(event.target.value)} />
        </div>
        <button type="submit">Apply days</button>
        <button
          type="button"
          onClick={() => {
            setFrom('')
            setTo('')
            setProblem(null)
            onChange(null)
          }}
        >
          Clear days
        </button>
      </div>
      {problem !== null && (
        <p id="days-problem" role="alert" className="error-text">
          {problem}
        </p>
      )}
      <p id="days-hint" className="hint">
        When a run started, at most {dateRangeDays} days. The list shows your local time, so a run can be on
        another day there.
      </p>
    </form>
  )
}
