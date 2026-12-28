import { useRef, useState, type SyntheticEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useServer, useServerWrites } from '../../api/servers'
import type { McpServer } from '../../api/types'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorNotice } from '../../components/ErrorNotice'
import { hasProblem, problemOf, useFocusOnProblem, type Problems } from '../../components/form/problems'
import { TextField } from '../../components/form/TextField'
import { useSnapshot } from '../../components/form/useSnapshot'
import { useSubmit } from '../../components/form/useSubmit'
import { NotFound } from '../../components/NotFound'
import { PageTitle } from '../../components/PageTitle'
import { parseId } from '../../components/params'
import { ResultArea } from '../../components/ResultArea'
import { Uncertain } from '../../components/Uncertain'
import { SecretField } from './SecretField'
import { check, EMPTY, movesElsewhere, trimmed, valuesOf, type ServerValues } from './server-form'
import { ResetTools } from './ServerResult'

export function ServerFormPage() {
  const { id: param } = useParams()
  const id = parseId(param)
  if (param === undefined) {
    return (
      <>
        <p>
          <Link to="/servers">All servers</Link>
        </p>
        <PageTitle>Register a server</PageTitle>
        <ServerForm server={null} />
      </>
    )
  }
  return id === null ? <NotFound /> : <EditServer key={id} id={id} />
}

function EditServer({ id }: { id: number }) {
  const query = useServer(id)
  const fresh = useSnapshot(query)
  return (
    <>
      <p>
        <Link to={`/servers/${id}`}>Back to the server</Link>
      </p>
      <PageTitle>{`Edit server #${id}`}</PageTitle>
      {!fresh && query.isError && <ErrorNotice error={query.error} title="The server could not be loaded" />}
      {fresh ? <ServerForm server={fresh} /> : !query.isError && <p role="status">Loading…</p>}
    </>
  )
}

const CODES = {
  E003: { fields: ['name', 'slug'], text: 'Another server already has this name or slug.' },
  E007: { fields: ['baseUrl', 'endpointPath'], text: 'The hub does not accept this address.' },
  E008: { fields: ['baseUrl'], text: 'The hub is not allowed to connect to this address.' },
}

function ServerForm({ server }: { server: McpServer | null }) {
  const navigate = useNavigate()
  const { register, update } = useServerWrites()
  const { state, submit, sending } = useSubmit<McpServer>({ once: true })
  const original = server === null ? EMPTY : valuesOf(server)
  const hadSecret = server?.authSecretSet ?? false
  const [values, setValues] = useState<ServerValues>(original)
  const [problems, setProblems] = useState<Problems>({})
  const [secretSent, setSecretSent] = useState(false)
  const [asking, setAsking] = useState(false)
  const secret = useRef<HTMLInputElement>(null)
  const form = useFocusOnProblem(problems)
  const moves = server !== null && movesElsewhere(original, values)
  const error = state.status === 'failed' ? state.error : null

  const field = (name: keyof ServerValues) => ({
    value: values[name],
    disabled: sending,
    problem: problemOf(name, problems, error, CODES),
    onChange: (value: string) => setValues((current) => ({ ...current, [name]: value })),
  })

  function onSubmit(event: SyntheticEvent) {
    event.preventDefault()
    const found = check(trimmed(values), secret.current?.value ?? '', server === null)
    setProblems(found)
    if (hasProblem(found)) {
      return
    }
    if (moves) {
      setAsking(true)
    } else {
      send()
    }
  }

  function send() {
    if (sending) {
      return
    }
    const { name, slug, baseUrl, endpointPath, authHeaderName } = trimmed(values)
    // Taken out of the page before anything is sent. From here on only the request has it.
    const authSecret = secret.current?.value ?? ''
    if (secret.current) {
      secret.current.value = ''
    }
    setSecretSent(authSecret !== '')
    const body = {
      name,
      slug,
      baseUrl,
      ...(endpointPath !== '' && { endpointPath }),
      ...(authHeaderName !== '' && { authHeaderName }),
      ...(authSecret !== '' && { authSecret }),
    }
    void submit(
      () => (server === null ? register(body) : update(server.id, body)),
      (saved) => {
        if (server === null) {
          void navigate(`/servers/${saved.id}`)
        }
      },
    ).then(() => setAsking(false))
  }

  if (state.status === 'done' && server !== null) {
    return (
      <ResultArea state={state}>
        <Saved server={state.data} />
      </ResultArea>
    )
  }
  return (
    <form ref={form} className="stack" onSubmit={onSubmit} noValidate>
      <ResultArea state={state}>
        {error !== null && (
          <ErrorNotice
            error={error}
            title={server === null ? 'The registration was not confirmed' : 'The change was not confirmed'}
          >
            <Uncertain error={error} check="Look into the list of servers before you try again." />
          </ErrorNotice>
        )}
      </ResultArea>
      <TextField label="Name" {...field('name')} />
      <TextField
        label="Slug"
        hint="The first part of the names of its tools, as in weather.get_forecast. Approvals that are still open become invalid if you change it later."
        {...field('slug')}
      />
      <TextField
        label="Base URL"
        inputMode="url"
        hint="https:// or http://, the host and an optional port, with nothing after it"
        {...field('baseUrl')}
      />
      <TextField label="Endpoint path" hint="Usually /mcp" {...field('endpointPath')} />
      <TextField
        label="Auth header name (optional)"
        hint={
          server === null
            ? 'For example Authorization'
            : 'For example Authorization. Without a name, the header and the secret are removed.'
        }
        {...field('authHeaderName')}
      />
      <SecretField
        input={secret}
        disabled={sending}
        problem={problemOf('authSecret', problems, error)}
        hint={
          <>
            The full value of the header, for example Bearer and a token. The hub stores it encrypted and
            never shows it again.
            {server !== null &&
              (hadSecret ? ' A secret is stored. Leave this empty to keep it.' : ' No secret is stored.')}
            {error !== null && secretSent && <strong> The field was cleared. Enter the secret again.</strong>}
          </>
        }
      />
      {/^\s*http:/i.test(values.baseUrl) && values.authHeaderName.trim() !== '' && (
        <div className="notice wait">
          <strong>
            <span aria-hidden="true">⚠ </span>The secret travels unencrypted
          </strong>
          <p>This address starts with http://. Anyone on the way to the server can read the secret.</p>
        </div>
      )}
      {moves && (
        <div className="notice wait" role="status">
          <MoveWarning hadSecret={hadSecret} />
        </div>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={sending}>
          {sending ? 'Sending…' : server === null ? 'Register' : 'Save'}
        </button>
        {sending && server === null && (
          <span role="status">The hub connects to the server. This can take a while.</span>
        )}
      </div>
      {asking && (
        <ConfirmDialog
          title="Change the destination of this server?"
          confirmLabel="Save the change"
          danger
          sending={sending}
          onConfirm={send}
          onCancel={() => setAsking(false)}
        >
          <MoveWarning hadSecret={hadSecret} />
        </ConfirmDialog>
      )}
    </form>
  )
}

function MoveWarning({ hadSecret }: { hadSecret: boolean }) {
  return (
    <>
      <strong>
        <span aria-hidden="true">⚠ </span>A new base URL, path or header name has two consequences
      </strong>
      <ul>
        <li>
          The stored secret is cleared.{' '}
          {hadSecret
            ? 'If the server still needs one, enter it in this form.'
            : 'At the moment there is none, so this changes nothing.'}
        </li>
        <li>
          Every classified tool of this server becomes UNCLASSIFIED and is detached from all agents. You have
          to read the tools again, classify them and give them to the agents again.
        </li>
      </ul>
    </>
  )
}

function Saved({ server }: { server: McpServer }) {
  return (
    <>
      <div role="status" className="notice good">
        <strong>
          <span aria-hidden="true">✓ </span>The server was saved
        </strong>
        {server.authHeaderName != null && !server.authSecretSet && (
          <p>No secret is stored for its header now. Edit the server to enter one.</p>
        )}
        {server.status === 'NEVER_CHECKED' && (
          <p>
            The hub has not connected with these settings yet. Read the tools again on the page of the server.
          </p>
        )}
      </div>
      <ResetTools server={server} />
      <p>
        <Link to={`/servers/${server.id}`}>Go to the server</Link>
      </p>
    </>
  )
}
