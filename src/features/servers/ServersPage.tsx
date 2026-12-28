import { Link, useSearchParams } from 'react-router'
import { useServers, useServerWrites } from '../../api/servers'
import type { McpServer } from '../../api/types'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { useSubmit } from '../../components/form/useSubmit'
import { IgnoredParams } from '../../components/IgnoredParams'
import { PageTitle } from '../../components/PageTitle'
import { Pagination } from '../../components/Pagination'
import { pagingParams, ParamReader } from '../../components/params'
import { RefreshBar } from '../../components/RefreshBar'
import { ResultArea } from '../../components/ResultArea'
import { StatusBadge } from '../../components/StatusBadge'
import { Uncertain } from '../../components/Uncertain'
import { UntrustedText } from '../../components/UntrustedText'
import { RefreshResult } from './ServerResult'

export function ServersPage() {
  const [params, setParams] = useSearchParams()
  const reader = new ParamReader(params)
  const paging = reader.paging()
  const query = useServers(paging)
  const { refresh } = useServerWrites()
  const check = useSubmit<McpServer>()

  return (
    <>
      <div className="toolbar">
        <PageTitle>Servers</PageTitle>
        <RefreshBar
          updatedAt={query.dataUpdatedAt}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      </div>
      <p>
        <Link to="/servers/new">Register a server</Link>
      </p>
      {reader.ignored && <IgnoredParams />}
      <ResultArea state={check.state}>
        {check.sending && <p role="status">The hub reads the tools. This can take a while.</p>}
        {check.state.status === 'done' && <RefreshResult server={check.state.data} />}
        {check.state.status === 'failed' && (
          <ErrorNotice error={check.state.error} title="The check was not confirmed">
            <Uncertain error={check.state.error} check="Look at the last check below." />
          </ErrorNotice>
        )}
      </ResultArea>
      {query.isError && (
        <ErrorNotice error={query.error} title="The servers could not be loaded">
          {query.data && <p>The list below may be outdated.</p>}
        </ErrorNotice>
      )}
      {query.isPending && <p role="status">Loading…</p>}
      {query.data?.items.length === 0 && <p>There are no servers here.</p>}
      {query.data && query.data.items.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="hint">Reading the tools again also notices tools that have changed.</caption>
            <thead>
              <tr>
                <th scope="col">Server</th>
                <th scope="col">Address</th>
                <th scope="col">Status</th>
                <th scope="col">Last check</th>
                <th scope="col">Tools</th>
                <th scope="col">All tools read</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {query.data.items.map((server) => (
                <tr key={server.id}>
                  <td className="agent excerpt">
                    <Link to={`/servers/${server.id}`}>
                      <UntrustedText text={server.name} />
                    </Link>
                  </td>
                  <td className="excerpt">
                    <UntrustedText text={server.baseUrl} />
                  </td>
                  <td>
                    <StatusBadge status={server.status} />
                  </td>
                  <td>{formatDateTime(server.lastCheckedAt)}</td>
                  <td>{server.toolCount}</td>
                  <td>{server.discoveryComplete ? 'Yes' : 'No'}</td>
                  <td>
                    <button
                      type="button"
                      disabled={check.sending}
                      aria-label={`Read tools of server #${server.id} again`}
                      onClick={() => void check.submit(() => refresh(server.id))}
                    >
                      Read tools
                    </button>
                  </td>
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
