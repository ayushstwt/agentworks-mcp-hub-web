import { Link, useSearchParams } from 'react-router'
import { useApprovals, type Listed } from '../../api/queries'
import type { Approval, ApprovalStatus } from '../../api/types'
import { AgentName } from '../../components/AgentName'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { parsePage } from '../../components/ids'
import { PageTitle } from '../../components/PageTitle'
import { Pagination } from '../../components/Pagination'
import { RefreshBar } from '../../components/RefreshBar'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText } from '../../components/UntrustedText'
import { useNow } from '../../components/useNow'
import { Countdown, millisLeft } from './Countdown'

const FILTERS: Record<ApprovalStatus | 'ALL', string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  DENIED: 'Denied',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
  ALL: 'All',
}

function isFilter(value: string | null): value is keyof typeof FILTERS {
  return value !== null && Object.hasOwn(FILTERS, value)
}

export function ApprovalsPage() {
  const [params, setParams] = useSearchParams()
  const wanted = params.get('status')
  const filter = isFilter(wanted) ? wanted : 'PENDING'
  const page = parsePage(params.get('page'))
  const query = useApprovals(filter === 'ALL' ? null : filter, page)

  return (
    <>
      <PageTitle>Approvals</PageTitle>
      <div className="toolbar">
        <div>
          <label htmlFor="status">Status</label>
          <select id="status" value={filter} onChange={(event) => setParams({ status: event.target.value })}>
            {Object.entries(FILTERS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <RefreshBar
          updatedAt={query.dataUpdatedAt}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      </div>
      {query.isError && (
        <ErrorNotice error={query.error} title="The approvals could not be loaded">
          {query.data && <p>The list below may be outdated.</p>}
        </ErrorNotice>
      )}
      {query.isPending && <p role="status">Loading…</p>}
      {query.data && <ApprovalTable list={query.data} filter={filter} />}
      {query.data && (
        <Pagination
          page={query.data.page}
          current={page}
          onChange={(next) => setParams({ status: filter, page: String(next + 1) })}
        />
      )}
    </>
  )
}

function ApprovalTable({ list, filter }: { list: Listed<Approval>; filter: keyof typeof FILTERS }) {
  const now = useNow(list.items.some((approval) => approval.status === 'PENDING'))
  if (list.items.length === 0) {
    return (
      <p>{filter === 'PENDING' ? 'Nothing is waiting for a decision.' : 'There are no approvals here.'}</p>
    )
  }
  return (
    <div className="table-wrap">
      <table>
        <caption className="hint">Newest first. Open an approval to read its arguments and decide.</caption>
        <thead>
          <tr>
            <th scope="col">Approval</th>
            <th scope="col">Tool</th>
            <th scope="col">Agent</th>
            <th scope="col">Status</th>
            <th scope="col">Requested</th>
            <th scope="col">Time to decide</th>
          </tr>
        </thead>
        <tbody>
          {list.items.map((approval) => (
            <tr key={approval.id}>
              <td>
                <Link to={`/approvals/${approval.id}`}>#{approval.id}</Link>
              </td>
              <td>
                <UntrustedText text={approval.toolName} />
              </td>
              <td>
                <AgentName id={approval.agentId} />
              </td>
              <td>
                <StatusBadge status={approval.status} />
              </td>
              <td>{formatDateTime(approval.requestedAt)}</td>
              <td>
                {approval.status === 'PENDING' ? (
                  <Countdown left={millisLeft(approval, list.clockOffsetMs, now)} />
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
