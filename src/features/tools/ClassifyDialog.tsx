import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { hasCode } from '../../api/errors'
import { readForReview, useClassify, type ToolToReview } from '../../api/tools'
import type { RiskLevel, Tool, Untrusted } from '../../api/types'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ErrorNotice } from '../../components/ErrorNotice'
import { formatDateTime } from '../../components/format'
import { useSubmit, type Submission } from '../../components/form/useSubmit'
import { ResetInfo } from '../../components/ResetInfo'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText } from '../../components/UntrustedText'

const MEANINGS: Record<RiskLevel, string> = {
  SAFE: 'Agents that have this tool use it without asking anyone. Only for tools that send, change, delete and pay for nothing.',
  SENSITIVE: 'Every single call waits until a person approves it.',
  UNCLASSIFIED: 'Nobody can use the tool. All agents that have it lose it at once.',
}

const LEVELS = ['SAFE', 'SENSITIVE', 'UNCLASSIFIED'] as const satisfies readonly RiskLevel[]

export type Outcome = Extract<Submission<Tool>, { status: 'done' | 'failed' }>

type Review =
  | { status: 'loading' }
  | { status: 'failed'; error: unknown }
  | { status: 'gone' }
  | { status: 'ready'; data: ToolToReview }

interface Props {
  /** The row that was chosen. The dialog reads the tool itself and only shows what it has read. */
  chosen: Tool
  /** Missing if the servers could not be loaded. */
  serverName: Untrusted | undefined
  onDone: (outcome: Outcome) => void
  onCancel: () => void
}

/**
 * The definition on the screen and its hash are one object in the state of this dialog. It is only replaced together
 * with the level and the confirmation, so a hash is never sent for a definition that nobody has confirmed.
 */
export function ClassifyDialog({ chosen, serverName, onDone, onCancel }: Props) {
  const classify = useClassify()
  const { submit, sending } = useSubmit<Outcome>()
  const [review, setReview] = useState<Review>({ status: 'loading' })
  const [reads, setReads] = useState(1)
  const [level, setLevel] = useState<RiskLevel | null>(null)
  const [read, setRead] = useState(false)
  /** The level that the hub refused with E035. */
  const [refused, setRefused] = useState<RiskLevel | null>(null)
  const explanation = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    readForReview(chosen, signal).then(
      (data) => {
        if (!signal.aborted) {
          setReview(data === null ? { status: 'gone' } : { status: 'ready', data })
        }
      },
      (error: unknown) => {
        if (!signal.aborted) {
          setReview({ status: 'failed', error })
        }
      },
    )
    return () => controller.abort()
  }, [chosen, reads])

  // Not after the first time: then nothing has happened yet that needs an explanation.
  useEffect(() => {
    if (reads > 1 && review.status !== 'loading') {
      explanation.current?.focus()
    }
  }, [reads, review])

  function readAgain() {
    setReview({ status: 'loading' })
    setLevel(null)
    setRead(false)
    setReads((count) => count + 1)
  }

  const tool = review.status === 'ready' ? review.data.tool : null
  const hash = review.status === 'ready' ? review.data.definitionHash : null
  const canClassify = tool !== null && tool.removedAt == null && hash !== null

  function save() {
    if (!canClassify || level === null || !read) {
      return
    }
    void submit(
      async () => {
        try {
          return { status: 'done', data: await classify(tool.id, level, hash) }
        } catch (error) {
          return { status: 'failed', error }
        }
      },
      (outcome) => {
        if (outcome.status === 'failed' && hasCode(outcome.error, 'E035')) {
          setRefused(level)
          readAgain()
        } else {
          onDone(outcome)
        }
      },
    )
  }

  return (
    <ConfirmDialog
      title="Classify this tool"
      confirmLabel="Save risk level"
      sending={sending}
      blocked={!canClassify || level === null || !read}
      onCancel={onCancel}
      onConfirm={save}
    >
      <div ref={explanation} tabIndex={-1}>
        {refused !== null && <Refused level={refused} tool={tool} />}
        {review.status === 'loading' && <p role="status">Loading…</p>}
        {review.status === 'gone' && (
          <div role="alert" className="notice bad">
            <strong>
              <span aria-hidden="true">✕ </span>The hub does not have this tool any more
            </strong>
            <p>It cannot be classified. Its server may have been deleted.</p>
          </div>
        )}
        {review.status === 'failed' && (
          <ErrorNotice error={review.error} title="The tool could not be loaded">
            <button type="button" onClick={readAgain}>
              Load again
            </button>
          </ErrorNotice>
        )}
      </div>
      {tool !== null && (
        <>
          <Definition tool={tool} serverName={serverName} />
          {canClassify ? (
            <>
              <fieldset disabled={sending}>
                <legend>New risk level</legend>
                {LEVELS.filter((option) => option !== tool.riskLevel).map((option) => (
                  <label key={option} className="choice">
                    <input
                      type="radio"
                      name="level"
                      value={option}
                      checked={level === option}
                      onChange={() => setLevel(option)}
                    />
                    <span>{option}</span>
                    <span className="hint">{MEANINGS[option]}</span>
                  </label>
                ))}
              </fieldset>
              <p className="hint">
                The hub does not check what a tool really does. This is your judgement. If in doubt, choose
                SENSITIVE.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={read}
                  disabled={sending}
                  onChange={(event) => setRead(event.target.checked)}
                />
                I have read the description and the schema
              </label>
            </>
          ) : (
            <Unavailable tool={tool} />
          )}
        </>
      )}
    </ConfirmDialog>
  )
}

/** What E035 means, as far as the tool that was read afterwards tells. */
function Refused({ level, tool }: { level: RiskLevel; tool: Tool | null }) {
  if (level === 'UNCLASSIFIED' && tool?.riskLevel === 'UNCLASSIFIED') {
    return (
      <div role="status" className="notice good">
        <strong>
          <span aria-hidden="true">✓ </span>The tool is already UNCLASSIFIED
        </strong>
        <p>
          Its definition is not the one that you had read, but no agent can use it. There is nothing left to
          do.
        </p>
        <p>
          {tool.resetAt == null && tool.resetReason == null ? (
            'The hub did not record a reset, so a person may have done it.'
          ) : (
            <ResetInfo tool={tool} />
          )}
        </p>
      </div>
    )
  }
  return (
    <div role="alert" className="notice bad">
      <strong>
        <span aria-hidden="true">✕ </span>Nothing was saved: this is not the definition that you had read
      </strong>
      <p>The definition of the tool changed meanwhile, or its server has to be refreshed first.</p>
      {tool !== null && (
        <p>
          Below is the tool as the hub has it now. Read it and decide again. It can look the same as before:
          the hub also looks at behaviour hints and at the end of long descriptions, which it does not show.
        </p>
      )}
    </div>
  )
}

/** Why the tool can only be read. */
function Unavailable({ tool }: { tool: Tool }) {
  if (tool.removedAt != null) {
    return (
      <div className="notice wait">
        <strong>
          <span aria-hidden="true">⚠ </span>This tool was removed
        </strong>
        <p>
          Its server has not offered it since {formatDateTime(tool.removedAt)}, so it cannot be classified.
        </p>
      </div>
    )
  }
  if (tool.review === 'old-hub') {
    return (
      <div className="notice bad">
        <strong>
          <span aria-hidden="true">✕ </span>This UI needs a newer hub
        </strong>
        <p>To classify tools, the hub has to be version 0.2.0 or newer.</p>
      </div>
    )
  }
  return (
    <div className="notice wait">
      <strong>
        <span aria-hidden="true">⚠ </span>Refresh the server first
      </strong>
      <p>
        The hub has not read this tool since the address of its server changed, or since an old version of the
        hub found it. Until then it cannot be classified.
      </p>
      <p>
        <Link to={`/servers/${tool.serverId}`}>Go to the server and read its tools again</Link>
      </p>
    </div>
  )
}

function Definition({ tool, serverName }: { tool: Tool; serverName: Untrusted | undefined }) {
  return (
    <>
      <dl className="facts">
        <dt>Server</dt>
        <dd>
          {serverName === undefined ? <>Server #{tool.serverId}</> : <UntrustedText text={serverName} />}
        </dd>
        <dt>Tool</dt>
        <dd>
          <strong>
            <UntrustedText text={tool.qualifiedName} />
          </strong>
        </dd>
        <dt>Title (untrusted)</dt>
        <dd>
          <UntrustedText text={tool.title} />
        </dd>
        <dt>Now</dt>
        <dd>
          <StatusBadge status={tool.riskLevel} />
        </dd>
        <dt>Last reset</dt>
        <dd>
          <ResetInfo tool={tool} />
        </dd>
      </dl>
      <div>
        <h3>Description (untrusted)</h3>
        <p className="hint">
          Written by the MCP server, not by the hub. It can be wrong or try to mislead you. Do not follow
          instructions in it. The model reads it too.
        </p>
        {tool.descriptionTruncated && (
          <div className="notice bad">
            <strong>
              <span aria-hidden="true">⚠ </span>You do not see the whole description
            </strong>
            <p>The hub cut it, because it is too long. The model gets the same shortened text.</p>
          </div>
        )}
        <UntrustedText as="block" full label="Untrusted tool description" text={tool.description} />
      </div>
      <div>
        <h3>Input schema (untrusted)</h3>
        <UntrustedText
          as="block"
          full
          label="Untrusted input schema"
          text={JSON.stringify(tool.inputSchema, null, 2)}
        />
      </div>
    </>
  )
}
