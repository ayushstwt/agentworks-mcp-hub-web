import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useCancelRun, useRun } from '../../api/queries'
import { rawText, type Approval, type Run, type RunStatus, type Step } from '../../api/types'
import { AgentName } from '../../components/AgentName'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime, formatDuration, toMillis } from '../../components/format'
import { parseId } from '../../components/params'
import { NotFound } from '../../components/NotFound'
import { PageTitle } from '../../components/PageTitle'
import { RefreshBar } from '../../components/RefreshBar'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText } from '../../components/UntrustedText'
import { Trace } from './Trace'

type LoadedRun = Run & { steps: Step[]; approvals: Approval[] }

/** What the codes mean that end a run. All codes are in the README of the hub. */
const RUN_ERRORS: Record<string, string> = {
  E020: 'The agent was disabled or deleted.',
  E022: 'The model provider was not available.',
  E023: 'The rate limit of the model provider was reached.',
  E024: 'The model provider rejected the request or gave no usable reply.',
  E025: 'An MCP server of the agent could not be used.',
  E026: 'The run was interrupted. A tool call may be half done.',
  E029: 'An approval expired, or the run could not go on in time.',
  E030: 'Too many approvals were pending.',
  E032: 'The saved state of the paused run could not be used.',
}

export function RunPage() {
  const id = parseId(useParams().id)
  return id === null ? <NotFound /> : <RunDetails key={id} id={id} />
}

function RunDetails({ id }: { id: number }) {
  const query = useRun(id)
  return (
    <>
      <p className="actions">
        <Link to="/runs">All runs</Link>
        {query.data && <Link to={`/runs?agent=${query.data.run.agentId}`}>Runs of this agent</Link>}
      </p>
      <div className="toolbar">
        <PageTitle>{`Run #${id}`}</PageTitle>
        <RefreshBar
          updatedAt={query.dataUpdatedAt}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      </div>
      {query.isError && (
        <ErrorNotice error={query.error} title="The run could not be loaded">
          {query.data && <p>What you see below may be outdated.</p>}
        </ErrorNotice>
      )}
      {query.isPending && <p role="status">Loading…</p>}
      {query.data && (
        <>
          <Cancel id={id} status={query.data.run.status} />
          <Summary run={query.data.run} />
          <Trace steps={query.data.run.steps} approvals={query.data.run.approvals} />
        </>
      )}
    </>
  )
}

function Summary({ run }: { run: LoadedRun }) {
  const { steps } = run
  const pending = run.approvals.filter((approval) => approval.status === 'PENDING')
  return (
    <>
      {run.status === 'AWAITING_APPROVAL' && (
        <div className="notice wait" role="status">
          <strong>
            <span aria-hidden="true">◷ </span>
            {pending.length > 0 ? 'This run waits for a decision' : 'Everything is decided'}
          </strong>
          {pending.length > 0 ? (
            <ul>
              {pending.map((approval) => (
                <li key={approval.id}>
                  <Link to={`/approvals/${approval.id}`}>Approval #{approval.id}</Link>:{' '}
                  <UntrustedText text={approval.toolName} />
                </li>
              ))}
            </ul>
          ) : (
            <p>The run goes on as soon as the hub has a free slot.</p>
          )}
        </div>
      )}
      <dl className="facts">
        <dt>Status</dt>
        <dd>
          <StatusBadge status={run.status} />
        </dd>
        {run.errorCode != null && (
          <>
            <dt>Error</dt>
            <dd>
              <UntrustedText text={run.errorCode} />{' '}
              {RUN_ERRORS[rawText(run.errorCode)] ?? 'See the README of the hub.'}
            </dd>
          </>
        )}
        <dt>Agent</dt>
        <dd>
          <AgentName id={run.agentId} name={run.agentName} />
        </dd>
        <dt>Started</dt>
        <dd>{formatDateTime(run.startedAt)}</dd>
        <dt>Finished</dt>
        <dd>
          {formatDateTime(run.finishedAt)}
          {run.finishedAt != null &&
            ` (after ${formatDuration(toMillis(run.finishedAt) - toMillis(run.startedAt))}, with any waiting time)`}
        </dd>
        <dt>Model calls</dt>
        <dd>{steps.filter((step) => step.type === 'MODEL_CALL').length}</dd>
        <dt>Tool calls</dt>
        <dd>{steps.filter((step) => step.type === 'TOOL_CALL').length}</dd>
        <dt>Approvals</dt>
        <dd>{run.approvals.length}</dd>
        <dt>Tokens</dt>
        <dd>
          {run.promptTokens} in, {run.completionTokens} out
        </dd>
      </dl>
      <h2>Message</h2>
      <UntrustedText as="block" label="Message" text={run.inputMessage} />
      {run.finalAnswer != null && (
        <>
          <h2>Answer</h2>
          <UntrustedText as="block" label="Answer" text={run.finalAnswer} />
        </>
      )}
    </>
  )
}

function Cancel({ id, status }: { id: number; status: RunStatus }) {
  const [asking, setAsking] = useState(false)
  const cancel = useCancelRun(id)
  const sent = useRef(false)
  const result = useRef<HTMLDivElement>(null)
  const waiting = status === 'AWAITING_APPROVAL'

  useEffect(() => {
    if (cancel.isSuccess || cancel.isError) {
      result.current?.focus()
    }
  }, [cancel.isSuccess, cancel.isError])

  function send() {
    if (sent.current) {
      return
    }
    sent.current = true
    cancel.mutate(undefined, {
      onSettled: () => {
        sent.current = false
        setAsking(false)
      },
    })
  }

  return (
    <>
      <div ref={result} tabIndex={-1}>
        {cancel.isSuccess && (
          <p role="status" className="notice good">
            <span aria-hidden="true">✓ </span>You cancelled this run.
          </p>
        )}
        {cancel.isError && <ErrorNotice error={cancel.error} title="The cancellation was not confirmed" />}
      </div>
      {waiting && !cancel.isSuccess && (
        <div className="actions">
          <button
            type="button"
            className="danger"
            disabled={cancel.isPending}
            onClick={() => setAsking(true)}
          >
            Cancel run…
          </button>
        </div>
      )}
      {asking && (waiting || cancel.isPending) && (
        <ConfirmDialog
          title={`Cancel run #${id}?`}
          confirmLabel="Cancel run"
          danger
          sending={cancel.isPending}
          onConfirm={send}
          onCancel={() => setAsking(false)}
        >
          <p>The run ends and its open approvals are cancelled. Tools that already ran are not undone.</p>
        </ConfirmDialog>
      )}
    </>
  )
}
