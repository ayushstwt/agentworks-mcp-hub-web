import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAgent, useAgentWrites } from '../../api/agents'
import type { Agent } from '../../api/types'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { useSubmit } from '../../components/form/useSubmit'
import { NotFound } from '../../components/NotFound'
import { PageTitle } from '../../components/PageTitle'
import { parseId } from '../../components/params'
import { RefreshBar } from '../../components/RefreshBar'
import { ResultArea } from '../../components/ResultArea'
import { StatusBadge } from '../../components/StatusBadge'
import { Uncertain } from '../../components/Uncertain'
import { UntrustedText } from '../../components/UntrustedText'
import { AgentTools } from './AgentTools'
import { RunPanel } from './RunPanel'

export function AgentPage() {
  const id = parseId(useParams().id)
  return id === null ? <NotFound /> : <AgentDetails key={id} id={id} />
}

function AgentDetails({ id }: { id: number }) {
  const query = useAgent(id)
  return (
    <>
      <p className="actions">
        <Link to="/agents">All agents</Link>
        <Link to={`/runs?agent=${id}`}>Runs of this agent</Link>
      </p>
      <div className="toolbar">
        <PageTitle>{`Agent #${id}`}</PageTitle>
        <RefreshBar
          updatedAt={query.dataUpdatedAt}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      </div>
      {query.isError && (
        <ErrorNotice error={query.error} title="The agent could not be loaded">
          {query.data && <p>What you see below may be outdated.</p>}
        </ErrorNotice>
      )}
      {query.isPending && <p role="status">Loading…</p>}
      {query.data && (
        <>
          <Actions agent={query.data} />
          <Facts agent={query.data} />
          <AgentTools agent={query.data} />
          <RunPanel agent={query.data} />
        </>
      )}
    </>
  )
}

function Facts({ agent }: { agent: Agent }) {
  return (
    <>
      <dl className="facts">
        <dt>Name</dt>
        <dd>
          <strong>
            <UntrustedText text={agent.name} />
          </strong>
        </dd>
        <dt>Slug</dt>
        <dd>
          <UntrustedText text={agent.slug} />
        </dd>
        <dt>Status</dt>
        <dd>
          <StatusBadge status={agent.enabled ? 'ENABLED' : 'DISABLED'} />
        </dd>
        <dt>Description</dt>
        <dd>
          <UntrustedText text={agent.description} />
        </dd>
        <dt>Model</dt>
        <dd>{agent.model == null ? 'Default of the hub' : <UntrustedText text={agent.model} />}</dd>
        <dt>Most model calls per run</dt>
        <dd>{agent.maxSteps ?? 'Limit of the hub'}</dd>
        <dt>Changed</dt>
        <dd>{formatDateTime(agent.updatedOn)}</dd>
      </dl>
      <h2>System prompt</h2>
      <UntrustedText as="block" label="System prompt" text={agent.systemPrompt} />
    </>
  )
}

function Actions({ agent }: { agent: Agent }) {
  const { setEnabled } = useAgentWrites()
  const { state, submit, sending } = useSubmit<Agent>()
  const [asking, setAsking] = useState(false)

  function change(enabled: boolean) {
    void submit(() => setEnabled(agent.id, enabled)).then(() => setAsking(false))
  }

  return (
    <>
      <ResultArea state={state}>
        {state.status === 'done' && (
          <p role="status" className="notice good">
            <span aria-hidden="true">✓ </span>The agent is now {state.data.enabled ? 'enabled' : 'disabled'}.
          </p>
        )}
        {state.status === 'failed' && (
          <ErrorNotice error={state.error} title="The change was not confirmed">
            <Uncertain error={state.error} check="Look at the status below." />
          </ErrorNotice>
        )}
      </ResultArea>
      <div className="actions">
        <Link to={`/agents/${agent.id}/edit`}>Edit</Link>
        {agent.enabled ? (
          <button type="button" className="danger" disabled={sending} onClick={() => setAsking(true)}>
            Disable…
          </button>
        ) : (
          <button type="button" disabled={sending} onClick={() => change(true)}>
            Enable
          </button>
        )}
      </div>
      {asking && (
        <ConfirmDialog
          title={`Disable agent #${agent.id}?`}
          confirmLabel="Disable agent"
          danger
          sending={sending}
          onConfirm={() => change(false)}
          onCancel={() => setAsking(false)}
        >
          <p>
            <UntrustedText text={agent.name} />
          </p>
          <p>
            It cannot be started any more. Its current runs fail at their next tool call, and paused runs fail
            when they would go on.
          </p>
        </ConfirmDialog>
      )}
    </>
  )
}
