import { Link, useSearchParams } from 'react-router'
import { useAgentList } from '../../api/agents'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { IgnoredParams } from '../../components/IgnoredParams'
import { PageTitle } from '../../components/PageTitle'
import { Pagination } from '../../components/Pagination'
import { pagingParams, ParamReader } from '../../components/params'
import { RefreshBar } from '../../components/RefreshBar'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText } from '../../components/UntrustedText'

export function AgentsPage() {
  const [params, setParams] = useSearchParams()
  const reader = new ParamReader(params)
  const paging = reader.paging()
  const query = useAgentList(paging)
  return (
    <>
      <div className="toolbar">
        <PageTitle>Agents</PageTitle>
        <RefreshBar
          updatedAt={query.dataUpdatedAt}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      </div>
      <p>
        <Link to="/agents/new">Create an agent</Link>
      </p>
      {reader.ignored && <IgnoredParams />}
      {query.isError && (
        <ErrorNotice error={query.error} title="The agents could not be loaded">
          {query.data && <p>The list below may be outdated.</p>}
        </ErrorNotice>
      )}
      {query.isPending && <p role="status">Loading…</p>}
      {query.data?.items.length === 0 && <p>There are no agents here.</p>}
      {query.data && query.data.items.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="hint">Open an agent to choose its tools or to run it.</caption>
            <thead>
              <tr>
                <th scope="col">Agent</th>
                <th scope="col">Description</th>
                <th scope="col">Status</th>
                <th scope="col">Tools</th>
                <th scope="col">Changed</th>
              </tr>
            </thead>
            <tbody>
              {query.data.items.map((agent) => (
                <tr key={agent.id}>
                  <td className="agent excerpt">
                    <Link to={`/agents/${agent.id}`}>
                      <UntrustedText text={agent.name} />
                    </Link>
                  </td>
                  <td className="excerpt">
                    <UntrustedText text={agent.description} />
                  </td>
                  <td>
                    <StatusBadge status={agent.enabled ? 'ENABLED' : 'DISABLED'} />
                  </td>
                  <td>{agent.tools.length}</td>
                  <td>{formatDateTime(agent.updatedOn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {query.data && (
        <Pagination
          page={query.data.page}
          current={paging.page}
          onChange={(page) => setParams(pagingParams({ ...paging, page }))}
        />
      )}
    </>
  )
}
