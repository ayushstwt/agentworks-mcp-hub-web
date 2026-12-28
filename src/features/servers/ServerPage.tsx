import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useServer, useServerWrites } from '../../api/servers'
import type { McpServer } from '../../api/types'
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
import { ServerResets } from './ServerResets'
import { RefreshResult } from './ServerResult'

export function ServerPage() {
  const id = parseId(useParams().id)
  return id === null ? <NotFound /> : <ServerDetails key={id} id={id} />
}

function ServerDetails({ id }: { id: number }) {
  const query = useServer(id)
  return (
    <>
      <p>
        <Link to="/servers">All servers</Link>
      </p>
      <div className="toolbar">
        <PageTitle>{`Server #${id}`}</PageTitle>
        <RefreshBar
          updatedAt={query.dataUpdatedAt}
          fetching={query.isFetching}
          onRefresh={() => void query.refetch()}
        />
      </div>
      {query.isError && (
        <ErrorNotice error={query.error} title="The server could not be loaded">
          {query.data && <p>What you see below may be outdated.</p>}
        </ErrorNotice>
      )}
      {query.isPending && <p role="status">Loading…</p>}
      {query.data && (
        <>
          <Actions server={query.data} />
          <Facts server={query.data} />
          <ServerResets id={id} />
        </>
      )}
    </>
  )
}

function Facts({ server }: { server: McpServer }) {
  return (
    <dl className="facts">
      <dt>Name</dt>
      <dd>
        <strong>
          <UntrustedText text={server.name} />
        </strong>
      </dd>
      <dt>Slug</dt>
      <dd>
        <UntrustedText text={server.slug} />
      </dd>
      <dt>Status</dt>
      <dd>
        <StatusBadge status={server.status} />
      </dd>
      <dt>Last check</dt>
      <dd>{formatDateTime(server.lastCheckedAt)}</dd>
      <dt>Last error</dt>
      <dd>
        <UntrustedText text={server.lastError} />
      </dd>
      <dt>All tools read</dt>
      <dd>{server.discoveryComplete ? 'Yes' : 'No'}</dd>
      <dt>Tools</dt>
      <dd>
        {server.toolCount} <Link to={`/tools?server=${server.id}`}>Show and classify them</Link>
      </dd>
      <dt>Base URL</dt>
      <dd>
        <UntrustedText text={server.baseUrl} />
      </dd>
      <dt>Endpoint path</dt>
      <dd>
        <UntrustedText text={server.endpointPath} />
      </dd>
      <dt>Auth header</dt>
      <dd>
        <UntrustedText text={server.authHeaderName} />
      </dd>
      <dt>Secret</dt>
      <dd>{server.authSecretSet ? 'Stored. The hub never shows it.' : 'None stored'}</dd>
    </dl>
  )
}

function Actions({ server }: { server: McpServer }) {
  const navigate = useNavigate()
  const { refresh, remove } = useServerWrites()
  const check = useSubmit<McpServer>()
  const deletion = useSubmit<void>({ once: true })
  const [asking, setAsking] = useState(false)
  const busy = check.sending || deletion.sending

  function deleteServer() {
    void deletion
      .submit(
        () => remove(server.id),
        () => void navigate('/servers'),
      )
      .then(() => setAsking(false))
  }

  return (
    <>
      <ResultArea state={check.state}>
        {check.sending && <p role="status">The hub reads the tools. This can take a while.</p>}
        {check.state.status === 'done' && <RefreshResult server={check.state.data} />}
        {check.state.status === 'failed' && (
          <ErrorNotice error={check.state.error} title="The check was not confirmed">
            <Uncertain error={check.state.error} check="Look at the last check below." />
          </ErrorNotice>
        )}
      </ResultArea>
      <ResultArea state={deletion.state}>
        {deletion.state.status === 'failed' && (
          <ErrorNotice error={deletion.state.error} title="The deletion was not confirmed">
            <Uncertain error={deletion.state.error} check="Look into the list of servers." />
          </ErrorNotice>
        )}
      </ResultArea>
      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => void check.submit(() => refresh(server.id))}
        >
          Read tools again
        </button>
        <Link to={`/servers/${server.id}/edit`}>Edit</Link>
        <button type="button" className="danger" disabled={busy} onClick={() => setAsking(true)}>
          Delete…
        </button>
      </div>
      {asking && (
        <ConfirmDialog
          title={`Delete server #${server.id}?`}
          confirmLabel="Delete server"
          danger
          sending={deletion.sending}
          onConfirm={deleteServer}
          onCancel={() => setAsking(false)}
        >
          <p>
            <UntrustedText text={server.name} />
          </p>
          <p>
            Its {server.toolCount} tools and the stored secret are deleted too, and all agents lose these
            tools. This cannot be undone.
          </p>
        </ConfirmDialog>
      )}
    </>
  )
}
