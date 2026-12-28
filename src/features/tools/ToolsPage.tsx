import { useState, type SyntheticEvent } from 'react'
import { useSearchParams } from 'react-router'
import { TOOL_SEARCH_LIMIT } from '../../api/limits'
import { useAllServers } from '../../api/servers'
import { ToolChangedError, useClassify, useTools, type ToolFilters } from '../../api/tools'
import type { McpServer, RiskLevel, Tool } from '../../api/types'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { useSubmit } from '../../components/form/useSubmit'
import { IgnoredParams } from '../../components/IgnoredParams'
import { PageTitle } from '../../components/PageTitle'
import { Pagination } from '../../components/Pagination'
import { pagingParams, ParamReader, parseId, type Paging } from '../../components/params'
import { RefreshBar } from '../../components/RefreshBar'
import { ResultArea } from '../../components/ResultArea'
import { StatusBadge } from '../../components/StatusBadge'
import { Uncertain } from '../../components/Uncertain'
import { UntrustedText, visibleString } from '../../components/UntrustedText'
import { ClassifyDialog } from './ClassifyDialog'

const parseName = (value: string) => (value !== '' && value.length <= TOOL_SEARCH_LIMIT ? value : null)

function addressOf({ serverId, name }: ToolFilters, paging: Paging): Record<string, string> {
  return {
    ...(serverId !== null && { server: String(serverId) }),
    ...(name !== null && { name }),
    ...pagingParams(paging),
  }
}

export function ToolsPage() {
  const [params, setParams] = useSearchParams()
  const reader = new ParamReader(params)
  const filters: ToolFilters = {
    serverId: reader.read('server', parseId),
    name: reader.read('name', parseName),
  }
  const paging = reader.paging()
  const tools = useTools(filters, paging)
  const servers = useAllServers()
  const classify = useClassify()
  const classification = useSubmit<Tool>()
  const [chosen, setChosen] = useState<Tool | null>(null)

  function change(changed: Partial<ToolFilters>) {
    setParams(addressOf({ ...filters, ...changed }, { ...paging, page: 0 }))
  }

  function save(tool: Tool, level: RiskLevel) {
    void classification.submit(() => classify(tool, level)).then(() => setChosen(null))
  }

  return (
    <>
      <div className="toolbar">
        <PageTitle>Tools</PageTitle>
        <RefreshBar
          updatedAt={tools.dataUpdatedAt}
          fetching={tools.isFetching}
          onRefresh={() => void tools.refetch()}
        />
      </div>
      <div className="filters">
        <ServerFilter
          serverId={filters.serverId}
          servers={servers.data?.items ?? []}
          incomplete={servers.data?.complete === false}
          failed={servers.isError}
          onChange={(serverId) => change({ serverId })}
        />
        <NameSearch key={filters.name} name={filters.name} onSearch={(name) => change({ name })} />
      </div>
      {reader.ignored && <IgnoredParams />}
      <p className="hint">
        Unclassified means that nobody has classified the tool yet, or that the hub reset it because its
        definition or the address of its server changed. The hub does not say which. Tools that a server no
        longer offers are not in this list; agents that had them still show them.
      </p>
      <ResultArea state={classification.state}>
        {classification.state.status === 'done' && (
          <p role="status" className="notice good">
            <span aria-hidden="true">✓ </span>
            <UntrustedText text={classification.state.data.qualifiedName} /> is now{' '}
            <StatusBadge status={classification.state.data.riskLevel} />
          </p>
        )}
        {classification.state.status === 'failed' && <ClassifyError error={classification.state.error} />}
      </ResultArea>
      {tools.isError && (
        <ErrorNotice error={tools.error} title="The tools could not be loaded">
          {tools.data && <p>The list below may be outdated.</p>}
        </ErrorNotice>
      )}
      {tools.isPending && <p role="status">Loading…</p>}
      {tools.data && (
        <ToolTable
          tools={tools.data.items}
          filtered={filters.serverId !== null || filters.name !== null}
          onChoose={setChosen}
        />
      )}
      {tools.data && (
        <Pagination
          page={tools.data.page}
          current={paging.page}
          onChange={(page) => setParams(addressOf(filters, { ...paging, page }))}
        />
      )}
      {chosen !== null && (
        <ClassifyDialog
          tool={chosen}
          serverName={servers.data?.items.find((server) => server.id === chosen.serverId)?.name}
          sending={classification.sending}
          onClassify={(level) => save(chosen, level)}
          onCancel={() => setChosen(null)}
        />
      )}
    </>
  )
}

function ClassifyError({ error }: { error: unknown }) {
  if (error instanceof ToolChangedError) {
    return (
      <div role="alert" className="notice bad">
        <strong>
          <span aria-hidden="true">✕ </span>The tool changed while you were reading it
        </strong>
        <p>Nothing was saved. Open it again and read the new version. It may also be gone.</p>
      </div>
    )
  }
  return (
    <ErrorNotice error={error} title="The classification was not confirmed">
      <Uncertain error={error} check="Look at the risk level below." />
    </ErrorNotice>
  )
}

interface ServerFilterProps {
  serverId: number | null
  servers: McpServer[]
  incomplete: boolean
  failed: boolean
  onChange: (serverId: number | null) => void
}

function ServerFilter({ serverId, servers, incomplete, failed, onChange }: ServerFilterProps) {
  return (
    <div>
      <label htmlFor="server">Server</label>
      <select
        id="server"
        value={serverId ?? ''}
        onChange={(event) => onChange(parseId(event.target.value))}
        aria-describedby="server-hint"
      >
        <option value="">All servers</option>
        {serverId !== null && !servers.some((server) => server.id === serverId) && (
          <option value={serverId}>Server #{serverId}</option>
        )}
        {servers.map((server) => (
          <option key={server.id} value={server.id}>
            {visibleString(server.name)}
          </option>
        ))}
      </select>
      <div id="server-hint">
        {incomplete && <p className="hint">Only the first servers are listed.</p>}
        {failed && <p className="hint">The servers to choose from could not be loaded.</p>}
      </div>
    </div>
  )
}

function NameSearch({ name, onSearch }: { name: string | null; onSearch: (name: string | null) => void }) {
  const [text, setText] = useState(name ?? '')

  function submit(event: SyntheticEvent) {
    event.preventDefault()
    onSearch(parseName(text.trim()))
  }

  return (
    <form role="search" className="filters" onSubmit={submit}>
      <div>
        <label htmlFor="name">Tool name contains</label>
        <input
          id="name"
          type="search"
          autoComplete="off"
          maxLength={TOOL_SEARCH_LIMIT}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <button type="submit">Search</button>
    </form>
  )
}

interface ToolTableProps {
  tools: Tool[]
  filtered: boolean
  onChoose: (tool: Tool) => void
}

function ToolTable({ tools, filtered, onChoose }: ToolTableProps) {
  if (tools.length === 0) {
    return (
      <p>{filtered ? 'No tool fits these filters.' : 'There are no tools here. Register a server first.'}</p>
    )
  }
  return (
    <div className="table-wrap">
      <table>
        <caption className="hint">
          Names and descriptions are written by the MCP servers and can be misleading.
        </caption>
        <thead>
          <tr>
            <th scope="col">Tool</th>
            <th scope="col">Description (untrusted)</th>
            <th scope="col">Risk level</th>
            <th scope="col">Found</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {tools.map((tool) => (
            <tr key={tool.id}>
              <td className="agent excerpt">
                <UntrustedText text={tool.qualifiedName} />
              </td>
              <td className="excerpt">
                <UntrustedText text={tool.description} />
              </td>
              <td>
                <StatusBadge status={tool.riskLevel} />
              </td>
              <td>{formatDateTime(tool.discoveredAt)}</td>
              <td>
                <button
                  type="button"
                  aria-label={`Read and classify tool #${tool.id}`}
                  onClick={() => onChoose(tool)}
                >
                  Classify…
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
