import { useState, type SyntheticEvent } from 'react'
import { Link } from 'react-router'
import { useAgent, useAgentWrites } from '../../api/agents'
import { ApiError } from '../../api/errors'
import { AGENT_LIMITS } from '../../api/limits'
import { useAllServers } from '../../api/servers'
import { useAllTools } from '../../api/tools'
import { rawText, type Agent, type AgentTool, type McpServer, type Tool } from '../../api/types'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorNotice } from '../../components/ErrorNotice'
import { useSnapshot } from '../../components/form/useSnapshot'
import { useSubmit } from '../../components/form/useSubmit'
import { ResultArea } from '../../components/ResultArea'
import { StatusBadge } from '../../components/StatusBadge'
import { Uncertain } from '../../components/Uncertain'
import { UntrustedText } from '../../components/UntrustedText'

interface Props {
  id: number
  onSaved: () => void
  onCancel: () => void
}

/** The hub replaces the whole list, so it starts with what the agent has right now. */
export function ToolPicker({ id, onSaved, onCancel }: Props) {
  const agentQuery = useAgent(id)
  const toolsQuery = useAllTools()
  const servers = useAllServers()
  const agent = useSnapshot(agentQuery)
  const tools = useSnapshot(toolsQuery)

  if (agent !== undefined && tools !== undefined && !servers.isPending) {
    return (
      <PickerForm
        agent={agent}
        catalog={tools.items}
        complete={tools.complete}
        servers={servers.data?.items ?? []}
        onSaved={onSaved}
        onCancel={onCancel}
      />
    )
  }
  const error = agentQuery.error ?? toolsQuery.error
  return error === null ? (
    <p role="status">Loading…</p>
  ) : (
    <ErrorNotice error={error} title="The tools to choose from could not be loaded">
      <button type="button" onClick={onCancel}>
        Close
      </button>
    </ErrorNotice>
  )
}

interface FormProps extends Omit<Props, 'id'> {
  agent: Agent
  catalog: Tool[]
  complete: boolean
  servers: McpServer[]
}

function PickerForm({ agent, catalog, complete, servers, onSaved, onCancel }: FormProps) {
  const [{ groups, others, dropped }] = useState(() => arrange(agent, catalog))
  const [chosen, setChosen] = useState<ReadonlySet<number>>(
    () => new Set(agent.tools.filter((tool) => !dropped.includes(tool)).map((tool) => tool.id)),
  )
  const [asking, setAsking] = useState(false)
  const { replaceTools } = useAgentWrites()
  const { state, submit, sending } = useSubmit<Agent>({ once: true })
  const error = state.status === 'failed' ? state.error : null
  const tooMany = chosen.size > AGENT_LIMITS.tools

  function toggle(id: number) {
    const next = new Set(chosen)
    if (!next.delete(id)) {
      next.add(id)
    }
    setChosen(next)
  }

  function send() {
    void submit(() => replaceTools(agent.id, [...chosen]), onSaved).then(() => setAsking(false))
  }

  function onSubmit(event: SyntheticEvent) {
    event.preventDefault()
    if (tooMany) {
      return
    }
    if (dropped.length > 0) {
      setAsking(true)
    } else {
      send()
    }
  }

  const row = (tool: Tool | AgentTool) => (
    <PickerRow
      key={tool.id}
      tool={tool}
      checked={chosen.has(tool.id)}
      sending={sending}
      refusal={refusalOf(error, tool.id)}
      onToggle={() => toggle(tool.id)}
    />
  )

  return (
    <form className="stack" onSubmit={onSubmit} aria-label="Tools the agent may use">
      <ResultArea state={state}>
        {error !== null && (
          <ErrorNotice error={error} title="The tools were not confirmed">
            <Uncertain error={error} check="Close this and look at the tools of the agent." />
          </ErrorNotice>
        )}
      </ResultArea>
      {dropped.length > 0 && (
        <div className="notice wait">
          <strong>
            <span aria-hidden="true">⚠ </span>Saving takes these tools away from the agent
          </strong>
          <DroppedTools tools={dropped} />
        </div>
      )}
      {!complete && (
        <p className="hint">There are more tools than can be listed here. The first ones are shown.</p>
      )}
      {groups.length === 0 && others.length === 0 && <p>There are no tools yet. Register a server first.</p>}
      {groups.map(([serverId, tools]) => {
        const server = servers.find((candidate) => candidate.id === serverId)
        return (
          <fieldset key={serverId}>
            <legend>{server ? <UntrustedText text={server.name} /> : `Server #${serverId}`}</legend>
            {tools.map(row)}
          </fieldset>
        )
      })}
      {others.length > 0 && (
        <fieldset>
          <legend>Other tools that the agent has</legend>
          {others.map(row)}
        </fieldset>
      )}
      <p className={tooMany ? 'error-text' : 'hint'} role={tooMany ? 'alert' : undefined}>
        {chosen.size} chosen. An agent can have at most {AGENT_LIMITS.tools}.
      </p>
      <div className="actions">
        <button type="submit" className="primary" disabled={sending || tooMany}>
          {sending ? 'Sending…' : 'Save tools'}
        </button>
        <button type="button" disabled={sending} onClick={onCancel}>
          Close without saving
        </button>
      </div>
      {asking && (
        <ConfirmDialog
          title="Take tools away?"
          confirmLabel="Save tools"
          danger
          sending={sending}
          onConfirm={send}
          onCancel={() => setAsking(false)}
        >
          <p>The hub only accepts tools that can be used now, so the agent loses:</p>
          <DroppedTools tools={dropped} />
        </ConfirmDialog>
      )}
    </form>
  )
}

function DroppedTools({ tools }: { tools: AgentTool[] }) {
  return (
    <ul>
      {tools.map((tool) => (
        <li key={tool.id}>
          <UntrustedText text={tool.qualifiedName} />:{' '}
          {tool.offered
            ? 'unclassified by now.'
            : 'no longer offered by its server. If it comes back, the agent does not get it again on its own.'}
        </li>
      ))}
    </ul>
  )
}

interface RowProps {
  tool: Tool | AgentTool
  checked: boolean
  sending: boolean
  /** What the hub said about this tool. */
  refusal: AgentError[]
  onToggle: () => void
}

type AgentError = ApiError['fieldErrors'][number]

function PickerRow({ tool, checked, sending, refusal, onToggle }: RowProps) {
  const id = `tool-${tool.id}`
  const level = 'riskLevel' in tool ? tool.riskLevel : null
  const unclassified = level === 'UNCLASSIFIED'
  return (
    <div className="choice">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={sending || unclassified}
        aria-invalid={refusal.length > 0}
        aria-describedby={`${id}-notes`}
        onChange={onToggle}
      />
      <label htmlFor={id}>
        <UntrustedText text={tool.qualifiedName} />
      </label>
      <div id={`${id}-notes`}>
        {/* The hub knows better by now if it refused the tool. */}
        {level !== null && refusal.length === 0 && <StatusBadge status={level} />}
        {unclassified && (
          <p className="hint">Cannot be chosen: only SAFE and SENSITIVE tools can be given to an agent.</p>
        )}
        {refusal.map((item, index) => (
          <p key={index} className="error-text">
            The hub refused it: <UntrustedText text={item.message} />
          </p>
        ))}
      </div>
      {unclassified && 'serverId' in tool && (
        <Link
          to={`/tools?${new URLSearchParams({ server: String(tool.serverId), name: rawText(tool.name) }).toString()}`}
        >
          Read and classify it
        </Link>
      )}
    </div>
  )
}

/** The hub puts the id of the tool into the field. */
function refusalOf(error: unknown, id: number): AgentError[] {
  return error instanceof ApiError && error.code === 'E019'
    ? error.fieldErrors.filter((item) => rawText(item.field) === String(id))
    : []
}

function arrange(agent: Agent, catalog: Tool[]) {
  const groups = new Map<number, Tool[]>()
  catalog.forEach((tool) => groups.set(tool.serverId, [...(groups.get(tool.serverId) ?? []), tool]))
  const known = new Map(catalog.map((tool) => [tool.id, tool]))
  const dropped = agent.tools.filter(
    (tool) => !tool.offered || known.get(tool.id)?.riskLevel === 'UNCLASSIFIED',
  )
  // Offered, but not among the tools that were loaded. They must not get lost just because of that.
  const others = agent.tools.filter((tool) => !known.has(tool.id) && !dropped.includes(tool))
  return { groups: [...groups], others, dropped }
}
