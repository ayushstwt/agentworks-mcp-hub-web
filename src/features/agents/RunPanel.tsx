import { useEffect, useRef, useState, type SyntheticEvent } from 'react'
import { Link } from 'react-router'
import { useAgentWrites } from '../../api/agents'
import { useRun, type LoadedRun } from '../../api/queries'
import type { Agent } from '../../api/types'
import { useLimits } from '../../api/useLimits'
import { IDLE_MS } from '../../auth/session'
import { ErrorNotice } from '../../components/ErrorNotice'
import {
  checkText,
  hasProblem,
  problemOf,
  useFocusOnProblem,
  type Problems,
} from '../../components/form/problems'
import { TextField } from '../../components/form/TextField'
import { useSubmit } from '../../components/form/useSubmit'
import { ResultArea } from '../../components/ResultArea'
import { Uncertain } from '../../components/Uncertain'
import { minutesText } from '../../idle-minutes'
import { RunSummary } from '../runs/RunSummary'
import { Trace } from '../runs/Trace'

export function RunPanel({ agent }: { agent: Agent }) {
  const { run } = useAgentWrites()
  const { runMessageChars, fromHub } = useLimits()
  const { state, submit, sending } = useSubmit<LoadedRun>()
  const [message, setMessage] = useState('')
  const [problems, setProblems] = useState<Problems>({})
  const [stopped, setStopped] = useState(false)
  const waiting = useRef<AbortController>(null)
  const form = useFocusOnProblem(problems)
  const error = state.status === 'failed' && !stopped ? state.error : null

  // Nobody waits for the answer any more once the page is left.
  useEffect(() => () => waiting.current?.abort(), [])

  function onSubmit(event: SyntheticEvent) {
    event.preventDefault()
    const found = { message: checkText(message, runMessageChars, { required: true }) }
    setProblems(found)
    if (hasProblem(found) || sending) {
      return
    }
    const controller = new AbortController()
    waiting.current = controller
    setStopped(false)
    void submit(() => run(agent.id, message, controller.signal))
  }

  function stopWaiting() {
    setStopped(true)
    waiting.current?.abort()
  }

  const runs = <Link to={`/runs?agent=${agent.id}`}>Runs of this agent</Link>
  return (
    <>
      <h2>Run</h2>
      <form ref={form} className="stack" onSubmit={onSubmit} noValidate aria-label="Run this agent">
        <TextField
          label="Message to the agent"
          rows={4}
          value={message}
          onChange={setMessage}
          disabled={sending || !agent.enabled}
          problem={problemOf('message', problems, error)}
          hint={`${message.length.toLocaleString('en')} of at most ${runMessageChars.toLocaleString('en')} characters.${fromHub ? '' : ' The hub can be set to less.'}`}
        />
        {!agent.enabled && <p>The agent is disabled. Enable it to run it.</p>}
        <div className="actions">
          <button type="submit" className="primary" disabled={sending || !agent.enabled}>
            {sending ? 'Running…' : 'Start run'}
          </button>
          {sending && (
            <button type="button" onClick={stopWaiting}>
              Stop waiting
            </button>
          )}
        </div>
      </form>
      {sending && (
        <div role="status" className="notice wait">
          <strong>The agent is working</strong>
          <p>
            This can take a few minutes. "Stop waiting" does not stop the run: it goes on in the hub and can
            still use tools.
          </p>
          <p>
            If you do nothing here for {minutesText(IDLE_MS / 60_000)}, you are logged out. The run goes on in
            the hub all the same. Log in again and look for it in the list of runs.
          </p>
        </div>
      )}
      <ResultArea state={state}>
        {state.status === 'failed' && stopped && (
          <div role="status" className="notice wait">
            <strong>You stopped waiting</strong>
            <p>If the run had started, it goes on in the hub. Look there before you start it again: {runs}</p>
          </div>
        )}
        {error !== null && (
          <ErrorNotice error={error} title="There is no result of the run">
            <Uncertain error={error} check="It may be going on. Look there before you start it again:" />
            <p>{runs}</p>
          </ErrorNotice>
        )}
        {state.status === 'done' && <RunResult key={state.data.id} started={state.data} />}
      </ResultArea>
    </>
  )
}

/** The answer to the start has no texts of the steps, and changes nothing any more when a paused run goes on. */
function RunResult({ started }: { started: LoadedRun }) {
  const query = useRun(started.id)
  const run = query.data?.run ?? started
  const onlyHere = run.finalAnswer == null && started.finalAnswer != null
  return (
    <section aria-label="Result of the run">
      <h3>
        <Link to={`/runs/${started.id}`}>Run #{started.id}</Link>
      </h3>
      {query.isError && (
        <ErrorNotice error={query.error} title="The details of the run could not be loaded">
          <p>What you see below may be incomplete.</p>
        </ErrorNotice>
      )}
      {onlyHere && query.data && (
        <p className="notice wait">
          The hub does not store texts. The answer is only shown here and is gone when you leave this page.
        </p>
      )}
      <RunSummary run={onlyHere ? { ...run, finalAnswer: started.finalAnswer } : run} />
      <Trace steps={run.steps} approvals={run.approvals} />
    </section>
  )
}
