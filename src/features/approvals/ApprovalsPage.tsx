import { Link, useSearchParams } from 'react-router'
import { useApprovals, type Listed } from '../../api/queries'
import type { Approval, ApprovalSort, ApprovalStatus } from '../../api/types'
import { AgentName } from '../../components/AgentName'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { IgnoredParams } from '../../components/IgnoredParams'
import { PageTitle } from '../../components/PageTitle'
import { Pagination } from '../../components/Pagination'
import { oneOf, pagingParams, ParamReader, type Paging } from '../../components/params'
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

type Filter = keyof typeof FILTERS

const SORTS: Record<ApprovalSort, string> = {
  expiresAt: 'Expires soonest',
  requestedAt: 'Newest first',
}

/** What is urgent only matters while it is pending. In other lists, what expired long ago would come first. */
function defaultSort(filter: Filter): ApprovalSort {
  return filter === 'PENDING' ? 'expiresAt' : 'requestedAt'
}

function readAddress(params: URLSearchParams) {
  const reader = new ParamReader(params)
  const filter = reader.read('status', oneOf(FILTERS)) ?? 'PENDING'
  const sort = reader.read('sort', oneOf(SORTS)) ?? defaultSort(filter)
  const paging = reader.paging()
  return { filter, sort, paging, ignored: reader.ignored }
}

function addressOf(filter: Filter, sort: ApprovalSort, paging: Paging): Record<string, string> {
  return { status: filter, ...(sort !== defaultSort(filter) && { sort }), ...pagingParams(paging) }
}

export function ApprovalsPage() {
  const [params, setParams] = useSearchParams()
  const { filter, sort, paging, ignored } = readAddress(params)
  const firstPage = { ...paging, page: 0 }
  const query = useApprovals(filter === 'ALL' ? null : filter, sort, paging)

  return (
    <>
      <PageTitle>Approvals</PageTitle>
      <div className="toolbar">
        <div className="filters">
          <div>
            <label htmlFor="status">Status</label>
            <select
              id="status"
              value={filter}
              onChange={(event) => {
                const next = oneOf(FILTERS)(event.target.value) ?? 'PENDING'
                setParams(addressOf(next, defaultSort(next), firstPage))
              }}
            >
              {Object.entries(FILTERS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sort">Sort by</label>
            <select
              id="sort"
              value={sort}
              onChange={(event) =>
                setParams(addressOf(filter, oneOf(SORTS)(event.target.value) ?? sort, firstPage))
              }
            >
              {Object.entries(SORTS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <RefreshBar
          updatedAt={query.dataUpdatedAt}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      </div>
      {ignored && <IgnoredParams />}
      {query.isError && (
        <ErrorNotice error={query.error} title="The approvals could not be loaded">
          {query.data && <p>The list below may be outdated.</p>}
        </ErrorNotice>
      )}
      {query.isPending && <p role="status">Loading…</p>}
      {query.data && <ApprovalTable list={query.data} filter={filter} sort={sort} />}
      {query.data && (
        <Pagination
          page={query.data.page}
          current={paging.page}
          onChange={(page) => setParams(addressOf(filter, sort, { ...paging, page }))}
        />
      )}
    </>
  )
}

/**
 * An older hub ignores the sort without a word. It also sends no names of agents in this list, which is how to
 * recognize it.
 */
function orderOf(approvals: Approval[], sort: ApprovalSort): string {
  if (approvals.some((approval) => approval.agentName == null)) {
    return 'The order is unknown, because this hub may be too old to sort. Look at the time left in each row.'
  }
  return sort === 'expiresAt' ? 'Expires soonest first.' : 'Newest first.'
}

interface TableProps {
  list: Listed<Approval>
  filter: Filter
  sort: ApprovalSort
}

function ApprovalTable({ list, filter, sort }: TableProps) {
  const now = useNow(list.items.some((approval) => approval.status === 'PENDING'))
  if (list.items.length === 0) {
    return (
      <p>{filter === 'PENDING' ? 'Nothing is waiting for a decision.' : 'There are no approvals here.'}</p>
    )
  }
  return (
    <div className="table-wrap">
      <table>
        <caption className="hint">
          {orderOf(list.items, sort)} Open an approval to read its arguments and decide.
        </caption>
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
              <td className="agent excerpt">
                <AgentName id={approval.agentId} name={approval.agentName} />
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
