import { Link, useSearchParams } from 'react-router'
import { useAgents, useRuns, type Listed } from '../../api/queries'
import type { Run } from '../../api/types'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { parseId, parsePage } from '../../components/ids'
import { PageTitle } from '../../components/PageTitle'
import { Pagination } from '../../components/Pagination'
import { RefreshBar } from '../../components/RefreshBar'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText, visibleString } from '../../components/UntrustedText'

export function RunsPage() {
  const [params, setParams] = useSearchParams()
  const agentId = parseId(params.get('agent'))
  const page = parsePage(params.get('page'))
  const agents = useAgents()
  const runs = useRuns(agentId, page)
  const known = agents.data?.agents ?? []

  return (
    <>
      <PageTitle>Runs</PageTitle>
      <div className="toolbar">
        <div>
          <label htmlFor="agent">Agent</label>
          <select
            id="agent"
            value={agentId ?? ''}
            disabled={agents.isPending}
            onChange={(event) => setParams(event.target.value === '' ? {} : { agent: event.target.value })}
          >
            <option value="">Choose an agent</option>
            {agentId !== null && !known.some((agent) => agent.id === agentId) && (
              <option value={agentId}>Agent #{agentId}</option>
            )}
            {known.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {visibleString(agent.name)}
              </option>
            ))}
          </select>
          {agents.data?.complete === false && <p className="hint">Only the first agents are listed.</p>}
        </div>
        {agentId !== null && (
          <RefreshBar
            updatedAt={runs.dataUpdatedAt}
            fetching={runs.isFetching}
            onRefresh={() => void runs.refetch()}
          />
        )}
      </div>
      {agents.isError && <ErrorNotice error={agents.error} title="The agents could not be loaded" />}
      {agentId === null && (
        <p>The hub lists runs per agent. Choose one, or open a run from one of its approvals.</p>
      )}
      {agentId !== null && runs.isPending && <p role="status">Loading…</p>}
      {runs.isError && (
        <ErrorNotice error={runs.error} title="The runs could not be loaded">
          {runs.data && <p>The list below may be outdated.</p>}
        </ErrorNotice>
      )}
      {runs.data && <RunTable list={runs.data} />}
      {runs.data && agentId !== null && (
        <Pagination
          page={runs.data.page}
          current={page}
          onChange={(next) => setParams({ agent: String(agentId), page: String(next + 1) })}
        />
      )}
    </>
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
