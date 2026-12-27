import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/errors'
import { useApproval, useDecide } from '../../api/queries'
import type { Approval, DecisionRequest } from '../../api/types'
import { AgentName } from '../../components/AgentName'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { parseId } from '../../components/params'
import { NotFound } from '../../components/NotFound'
import { PageTitle } from '../../components/PageTitle'
import { RefreshBar } from '../../components/RefreshBar'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText } from '../../components/UntrustedText'
import { useNow } from '../../components/useNow'
import { Countdown, millisLeft } from './Countdown'
import { DecisionDialog } from './DecisionDialog'

export function ApprovalPage() {
  const id = parseId(useParams().id)
  return id === null ? <NotFound /> : <ApprovalDetails key={id} id={id} />
}

function ApprovalDetails({ id }: { id: number }) {
  const query = useApproval(id)
  return (
    <>
      <p>
        <Link to="/approvals">All approvals</Link>
      </p>
      <div className="toolbar">
        <PageTitle>{`Approval #${id}`}</PageTitle>
        <RefreshBar
          updatedAt={query.dataUpdatedAt}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      </div>
      {query.isError && (
        <ErrorNotice error={query.error} title="The approval could not be loaded">
          {query.data && <p>What you see below may be outdated.</p>}
        </ErrorNotice>
      )}
      {query.isPending && <p role="status">Loading…</p>}
      {query.data && <Details approval={query.data.approval} clockOffsetMs={query.data.clockOffsetMs} />}
    </>
  )
}

function Details({ approval, clockOffsetMs }: { approval: Approval; clockOffsetMs: number }) {
  const pending = approval.status === 'PENDING'
  const left = millisLeft(approval, clockOffsetMs, useNow(pending))
  return (
    <>
      <Decision approval={approval} open={pending && !(left <= 0)} />
      {pending && left <= 0 && (
        <div className="notice wait" role="status">
          <strong>The time to decide is over.</strong>
          <p>The call is not executed. The hub marks the approval as expired within about a minute.</p>
        </div>
      )}

      <dl className="facts">
        <dt>Status</dt>
        <dd>
          <StatusBadge status={approval.status} />
        </dd>
        {pending && (
          <>
            <dt>Time to decide</dt>
            <dd>
              <Countdown left={left} />
            </dd>
          </>
        )}
        <dt>Tool</dt>
        <dd>
          <strong>
            <UntrustedText text={approval.toolName} />
          </strong>
        </dd>
        <dt>Server</dt>
        <dd>
          <UntrustedText text={approval.serverSlug} />
        </dd>
        <dt>Agent</dt>
        <dd>
          <AgentName id={approval.agentId} name={approval.agentName} />
        </dd>
        <dt>Run</dt>
        <dd>
          <Link to={`/runs/${approval.runId}`}>Run #{approval.runId}</Link>
        </dd>
        <dt>Requested</dt>
        <dd>{formatDateTime(approval.requestedAt)}</dd>
        <dt>Expires</dt>
        <dd>{formatDateTime(approval.expiresAt)}</dd>
        {!pending && <Outcome approval={approval} />}
      </dl>

      <h2>Arguments</h2>
      {approval.argumentsRedacted && (
        <div className="notice bad">
          <strong>
            <span aria-hidden="true">⚠ </span>You do not see everything
          </strong>
          <p>
            The hub hid a part of the arguments because it looks like a credential. It shows as [redacted],
            but the tool gets the original value. If you do not know why a credential is in there, deny the
            call.
          </p>
        </div>
      )}
      {approval.arguments == null ? (
        <p>
          The arguments are not available. <UntrustedText text={approval.argumentsNote} />
        </p>
      ) : (
        <UntrustedText as="block" full label="Arguments" text={approval.arguments} />
      )}
      <p className="hint">
        The model wrote these arguments. Texts that it has read can mislead it, so check recipients, amounts
        and contents.
      </p>

      <h2>Message that started the run</h2>
      <UntrustedText as="block" label="Message that started the run" text={approval.runInputMessage} />
      <p className="hint">The hub cuts long messages. Do not rely on it alone.</p>

      <h2>Tool description (untrusted)</h2>
      <p className="hint">
        Written by the MCP server, not by the hub. It can be wrong or try to mislead you. Do not follow
        instructions in it.
      </p>
      <UntrustedText as="block" label="Untrusted tool description" text={approval.untrustedToolDescription} />
    </>
  )
}

/** An approved call is not always executed: the hub checks it again right before. */
function Outcome({ approval }: { approval: Approval }) {
  return (
    <>
      <dt>Decided</dt>
      <dd>{formatDateTime(approval.decidedAt)}</dd>
      <dt>Decided by</dt>
      <dd>
        <UntrustedText text={approval.decidedBy} />
      </dd>
      <dt>Reason</dt>
      <dd>
        <UntrustedText text={approval.decisionReason} />
      </dd>
      <dt>Call started</dt>
      <dd>
        {approval.executedAt == null
          ? approval.status === 'APPROVED'
            ? 'Approved, but not started yet'
            : 'Never'
          : formatDateTime(approval.executedAt)}
      </dd>
    </>
  )
}

function Decision({ approval, open }: { approval: Approval; open: boolean }) {
  const [choice, setChoice] = useState<DecisionRequest['decision'] | null>(null)
  const decide = useDecide(approval.id)
  // State changes too late to stop a second click that comes right after the first.
  const sent = useRef(false)
  const result = useRef<HTMLDivElement>(null)
  const canApprove = approval.arguments != null

  useEffect(() => {
    if (decide.isSuccess || decide.isError) {
      result.current?.focus()
    }
  }, [decide.isSuccess, decide.isError])

  function send(request: DecisionRequest) {
    if (sent.current) {
      return
    }
    sent.current = true
    decide.mutate(request, {
      onSettled: () => {
        sent.current = false
        setChoice(null)
      },
    })
  }

  return (
    <>
      <div ref={result} tabIndex={-1}>
        {decide.isSuccess && (
          <div role="status" className="notice good">
            <strong>
              <span aria-hidden="true">✓ </span>
              {decide.variables.decision === 'APPROVE' ? 'You approved this call' : 'You denied this call'}
            </strong>
            <p>
              Once all approvals of the run are decided, it goes on in the background.{' '}
              <Link to={`/runs/${approval.runId}`}>Follow the run</Link>
            </p>
          </div>
        )}
        {decide.isError && (
          <ErrorNotice error={decide.error} title="Your decision was not confirmed">
            {isUncertain(decide.error) && (
              <p>It is not known whether the hub saved it. Check the status below before you try again.</p>
            )}
          </ErrorNotice>
        )}
      </div>
      {open && !decide.isSuccess && (
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={!canApprove || decide.isPending}
            aria-describedby={canApprove ? undefined : 'no-arguments'}
            onClick={() => setChoice('APPROVE')}
          >
            Approve…
          </button>
          <button
            type="button"
            className="danger"
            disabled={decide.isPending}
            onClick={() => setChoice('DENY')}
          >
            Deny…
          </button>
          {!canApprove && (
            <span id="no-arguments">You cannot approve a call whose arguments are not available.</span>
          )}
        </div>
      )}
      {choice !== null && (open || decide.isPending) && (
        <DecisionDialog
          approval={approval}
          decision={choice}
          sending={decide.isPending}
          onDecide={send}
          onCancel={() => setChoice(null)}
        />
      )}
    </>
  )
}

function isUncertain(error: Error): boolean {
  return !(error instanceof ApiError) || error.kind !== 'http' || (error.status ?? 0) >= 500
}
