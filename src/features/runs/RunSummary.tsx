import { Link } from 'react-router'
import type { LoadedRun } from '../../api/queries'
import { rawText } from '../../api/types'
import { AgentName } from '../../components/AgentName'
import { formatDateTime, formatDuration, toMillis } from '../../components/format'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText } from '../../components/UntrustedText'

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

export function RunSummary({ run }: { run: LoadedRun }) {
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
