import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useCancelRun, useRun } from '../../api/queries'
import type { RunStatus } from '../../api/types'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorNotice } from '../../components/ErrorNotice'
import { parseId } from '../../components/params'
import { NotFound } from '../../components/NotFound'
import { PageTitle } from '../../components/PageTitle'
import { RefreshBar } from '../../components/RefreshBar'
import { RunSummary } from './RunSummary'
import { Trace } from './Trace'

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
          <RunSummary run={query.data.run} />
          <Trace steps={query.data.run.steps} approvals={query.data.run.approvals} />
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
