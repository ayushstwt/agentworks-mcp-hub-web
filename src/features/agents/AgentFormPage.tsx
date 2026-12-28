import { useState, type SyntheticEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAgent, useAgentWrites } from '../../api/agents'
import { AGENT_LIMITS } from '../../api/limits'
import { rawText, type Agent } from '../../api/types'
import { useLimits } from '../../api/useLimits'
import { ErrorNotice } from '../../components/ErrorNotice'
import {
  checkSlug,
  checkText,
  hasProblem,
  problemOf,
  useFocusOnProblem,
  type Problems,
} from '../../components/form/problems'
import { TextField } from '../../components/form/TextField'
import { useSnapshot } from '../../components/form/useSnapshot'
import { useSubmit } from '../../components/form/useSubmit'
import { NotFound } from '../../components/NotFound'
import { PageTitle } from '../../components/PageTitle'
import { parseId } from '../../components/params'
import { ResultArea } from '../../components/ResultArea'
import { Uncertain } from '../../components/Uncertain'

export function AgentFormPage() {
  const { id: param } = useParams()
  const id = parseId(param)
  if (param === undefined) {
    return (
      <>
        <p>
          <Link to="/agents">All agents</Link>
        </p>
        <PageTitle>Create an agent</PageTitle>
        <AgentForm agent={null} />
      </>
    )
  }
  return id === null ? <NotFound /> : <EditAgent key={id} id={id} />
}

function EditAgent({ id }: { id: number }) {
  const query = useAgent(id)
  const fresh = useSnapshot(query)
  return (
    <>
      <p>
        <Link to={`/agents/${id}`}>Back to the agent</Link>
      </p>
      <PageTitle>{`Edit agent #${id}`}</PageTitle>
      {!fresh && query.isError && <ErrorNotice error={query.error} title="The agent could not be loaded" />}
      {fresh ? <AgentForm agent={fresh} /> : !query.isError && <p role="status">Loading…</p>}
    </>
  )
}

interface Values {
  name: string
  slug: string
  description: string
  systemPrompt: string
  model: string
  maxSteps: string
}

function valuesOf(agent: Agent | null): Values {
  return {
    name: rawText(agent?.name),
    slug: rawText(agent?.slug),
    description: rawText(agent?.description),
    systemPrompt: rawText(agent?.systemPrompt),
    model: rawText(agent?.model),
    maxSteps: agent?.maxSteps == null ? '' : String(agent.maxSteps),
  }
}

function check(values: Values, highestSteps: number): Problems {
  const steps = values.maxSteps.trim()
  const { min } = AGENT_LIMITS.maxSteps
  const validSteps = /^\d{1,3}$/.test(steps) && Number(steps) >= min && Number(steps) <= highestSteps
  return {
    name: checkText(values.name.trim(), AGENT_LIMITS.name, { required: true }),
    slug: checkSlug(values.slug.trim(), AGENT_LIMITS.slug),
    description: checkText(values.description, AGENT_LIMITS.description),
    systemPrompt: checkText(values.systemPrompt, AGENT_LIMITS.systemPrompt, { required: true }),
    model: checkText(values.model.trim(), AGENT_LIMITS.model),
    maxSteps:
      steps === '' || validSteps ? null : `Enter a whole number from ${min} to ${highestSteps}, or nothing.`,
  }
}

const CODES = { E016: { fields: ['slug'], text: 'Another agent already has this slug.' } }

function AgentForm({ agent }: { agent: Agent | null }) {
  const navigate = useNavigate()
  const { create, update } = useAgentWrites()
  const { runSteps, fromHub } = useLimits()
  const { state, submit, sending } = useSubmit<Agent>({ once: true })
  const [values, setValues] = useState(() => valuesOf(agent))
  const [enabled, setEnabled] = useState(true)
  const [problems, setProblems] = useState<Problems>({})
  const form = useFocusOnProblem(problems)
  const error = state.status === 'failed' ? state.error : null

  const field = (name: keyof Values) => ({
    value: values[name],
    disabled: sending,
    problem: problemOf(name, problems, error, CODES),
    onChange: (value: string) => setValues((current) => ({ ...current, [name]: value })),
  })

  function onSubmit(event: SyntheticEvent) {
    event.preventDefault()
    const found = check(values, runSteps)
    setProblems(found)
    if (hasProblem(found)) {
      return
    }
    const body = {
      name: values.name.trim(),
      slug: values.slug.trim(),
      systemPrompt: values.systemPrompt,
      ...(values.description.trim() !== '' && { description: values.description }),
      ...(values.model.trim() !== '' && { model: values.model.trim() }),
      ...(values.maxSteps.trim() !== '' && { maxSteps: Number(values.maxSteps) }),
    }
    void submit(
      // Without `enabled`, an update leaves it alone. Otherwise it could switch on what somebody just switched off.
      () => (agent === null ? create({ ...body, enabled }) : update(agent.id, body)),
      (saved) => void navigate(`/agents/${saved.id}`),
    )
  }

  return (
    <form ref={form} className="stack" onSubmit={onSubmit} noValidate>
      <ResultArea state={state}>
        {error !== null && (
          <ErrorNotice
            error={error}
            title={agent === null ? 'The new agent was not confirmed' : 'The change was not confirmed'}
          >
            <Uncertain error={error} check="Look into the list of agents before you try again." />
          </ErrorNotice>
        )}
      </ResultArea>
      <TextField label="Name" {...field('name')} />
      <TextField label="Slug" hint="Lowercase letters, digits and hyphens" {...field('slug')} />
      <TextField label="Description (optional)" rows={2} {...field('description')} />
      <TextField
        label="System prompt"
        rows={10}
        hint={`${values.systemPrompt.length.toLocaleString('en')} of ${AGENT_LIMITS.systemPrompt.toLocaleString('en')} characters. It is sent to the model provider, so do not put secrets into it.`}
        {...field('systemPrompt')}
      />
      <TextField
        label="Model (optional)"
        hint="The name at the provider. Without one, the hub uses its default."
        {...field('model')}
      />
      <TextField
        label="Most model calls per run (optional)"
        inputMode="numeric"
        hint={`Can only lower the limit of the hub, which is ${fromHub ? '' : 'at most '}${runSteps}.`}
        {...field('maxSteps')}
      />
      {agent === null ? (
        <label className="check">
          <input
            type="checkbox"
            checked={enabled}
            disabled={sending}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          Enabled
        </label>
      ) : (
        <p className="hint">
          Tools stay as they are. You enable, disable and change them on the page of the agent.
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={sending}>
          {sending ? 'Sending…' : agent === null ? 'Create' : 'Save'}
        </button>
      </div>
    </form>
  )
}
