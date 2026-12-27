import { Link, useSearchParams } from 'react-router'
import { ApiError } from '../../api/errors'
import { useAgents, useRuns, type Listed, type RunFilters } from '../../api/queries'
import type { Run, RunStatus } from '../../api/types'
import { AgentName } from '../../components/AgentName'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { IgnoredParams } from '../../components/IgnoredParams'
import { PageTitle } from '../../components/PageTitle'
import { Pagination } from '../../components/Pagination'
import { oneOf, pagingParams, ParamReader, parseDay, parseId, type Paging } from '../../components/params'
import { RefreshBar } from '../../components/RefreshBar'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText, visibleString } from '../../components/UntrustedText'
import { DayFilter } from './DayFilter'

const STATUSES: Record<RunStatus, string> = {
  RUNNING: 'Running',
  AWAITING_APPROVAL: 'Awaiting approval',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
  TIMED_OUT: 'Timed out',
  MAX_STEPS_REACHED: 'Limit reached',
  CANCELLED: 'Cancelled',
}

function readAddress(params: URLSearchParams) {
  const reader = new ParamReader(params)
  const status = reader.read('status', oneOf(STATUSES))
  const agentId = reader.read('agent', parseId)
  const from = reader.read('from', parseDay)
  const to = reader.read('to', parseDay)
  const days = from !== null && to !== null && from <= to ? { from, to } : null
  const filters: RunFilters = { status, agentId, days }
  const paging = reader.paging()
  const halfRange = days === null && (from !== null || to !== null)
  return { filters, paging, ignored: reader.ignored || halfRange }
}

function addressOf({ status, agentId, days }: RunFilters, paging: Paging): Record<string, string> {
  return {
    ...(status !== null && { status }),
    ...(agentId !== null && { agent: String(agentId) }),
    ...days,
    ...pagingParams(paging),
  }
}

export function RunsPage() {
  const [params, setParams] = useSearchParams()
  const { filters, paging, ignored } = readAddress(params)
  const runs = useRuns(filters, paging)
  const outdatedHub = isOutdatedHub(runs.error)

  /** Another filter starts at the first page again. */
  function change(changed: Partial<RunFilters>) {
    setParams(addressOf({ ...filters, ...changed }, { ...paging, page: 0 }))
  }

  return (
    <>
      <div className="toolbar">
        <PageTitle>Runs</PageTitle>
        <RefreshBar
          updatedAt={runs.dataUpdatedAt}
          fetching={runs.isFetching}
          onRefresh={() => void runs.refetch()}
        />
      </div>
      <div className="filters">
        <div>
          <label htmlFor="status">Status</label>
          <select
            id="status"
            value={filters.status ?? ''}
            onChange={(event) => change({ status: oneOf(STATUSES)(event.target.value) })}
          >
            <option value="">All</option>
            {Object.entries(STATUSES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <AgentFilter
          agentId={filters.agentId}
          runs={runs.data?.items ?? []}
          onChange={(agentId) => change({ agentId })}
        />
        <DayFilter
          key={`${filters.days?.from} ${filters.days?.to}`}
          days={filters.days}
          onChange={(days) => change({ days })}
        />
      </div>
      {ignored && <IgnoredParams />}
      {runs.isPending && <p role="status">Loading…</p>}
      {outdatedHub && (
        <div role="alert" className="notice bad">
          <strong>
            <span aria-hidden="true">✕ </span>This UI needs a newer hub
          </strong>
          <p>
            The hub has no list of all runs, so it is older than this UI. Update the hub. Until then, you can
            still open a run from one of its approvals.
          </p>
        </div>
      )}
      {runs.isError && !outdatedHub && (
        <ErrorNotice error={runs.error} title="The runs could not be loaded">
          {runs.data && <p>The list below may be outdated.</p>}
        </ErrorNotice>
      )}
      {runs.data && <RunTable list={runs.data} />}
      {runs.data && (
        <Pagination
          page={runs.data.page}
          current={paging.page}
          onChange={(page) => setParams(addressOf(filters, { ...paging, page }))}
        />
      )}
    </>
  )
}

/** This list exists in every hub that this UI is made for, even if it is empty. */
function isOutdatedHub(error: unknown): boolean {
  return error instanceof ApiError && error.kind === 'http' && error.status === 404
}

interface AgentFilterProps {
  agentId: number | null
  runs: Run[]
  onChange: (agentId: number | null) => void
}

function AgentFilter({ agentId, runs, onChange }: AgentFilterProps) {
  const agents = useAgents()
  const known = agents.data?.agents ?? []
  // Deleted agents are not in the list of agents, but their runs still have the name.
  const name = runs.find((run) => run.agentId === agentId)?.agentName
  return (
    <div>
      <label htmlFor="agent">Agent</label>
      <select
        id="agent"
        value={agentId ?? ''}
        onChange={(event) => onChange(parseId(event.target.value))}
        aria-describedby="agent-hint"
      >
        <option value="">All agents</option>
        {agentId !== null && !known.some((agent) => agent.id === agentId) && (
          <option value={agentId}>{name == null ? `Agent #${agentId}` : visibleString(name)}</option>
        )}
        {known.map((agent) => (
          <option key={agent.id} value={agent.id}>
            {visibleString(agent.name)}
          </option>
        ))}
      </select>
      <div id="agent-hint">
        {agents.data?.complete === false && <p className="hint">Only the first agents are listed.</p>}
        {agents.isError && <p className="hint">The agents to choose from could not be loaded.</p>}
      </div>
    </div>
  )
}

function RunTable({ list }: { list: Listed<Run> }) {
  if (list.items.length === 0) {
    return <p>There are no runs here.</p>
  }
  return (
    <div className="table-wrap">
      <table>
        <caption className="hint">Newest first.</caption>
        <thead>
          <tr>
            <th scope="col">Run</th>
            <th scope="col">Agent</th>
            <th scope="col">Message</th>
            <th scope="col">Status</th>
            <th scope="col">Error</th>
            <th scope="col">Started</th>
            <th scope="col">Finished</th>
          </tr>
        </thead>
        <tbody>
          {list.items.map((run) => (
            <tr key={run.id}>
              <td>
                <Link to={`/runs/${run.id}`}>#{run.id}</Link>
              </td>
              <td className="agent excerpt">
                <AgentName id={run.agentId} name={run.agentName} />
              </td>
              <td className="excerpt">
                <UntrustedText text={run.inputMessage} />
              </td>
              <td>
                <StatusBadge status={run.status} />
              </td>
              <td>
                <UntrustedText text={run.errorCode} />
              </td>
              <td>{formatDateTime(run.startedAt)}</td>
              <td>{formatDateTime(run.finishedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
