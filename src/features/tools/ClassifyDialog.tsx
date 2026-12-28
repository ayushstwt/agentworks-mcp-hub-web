import { useState } from 'react'
import type { RiskLevel, Tool, Untrusted } from '../../api/types'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { StatusBadge } from '../../components/StatusBadge'
import { UntrustedText } from '../../components/UntrustedText'

const MEANINGS: Record<RiskLevel, string> = {
  SAFE: 'Agents that have this tool use it without asking anyone. Only for tools that send, change, delete and pay for nothing.',
  SENSITIVE: 'Every single call waits until a person approves it.',
  UNCLASSIFIED: 'Nobody can use the tool. All agents that have it lose it at once.',
}

const LEVELS = ['SAFE', 'SENSITIVE', 'UNCLASSIFIED'] as const satisfies readonly RiskLevel[]

interface Props {
  tool: Tool
  /** Missing if the servers could not be loaded. */
  serverName: Untrusted | undefined
  sending: boolean
  onClassify: (level: RiskLevel) => void
  onCancel: () => void
}

export function ClassifyDialog({ tool, serverName, sending, onClassify, onCancel }: Props) {
  const [level, setLevel] = useState<RiskLevel | null>(null)
  const [read, setRead] = useState(false)

  return (
    <ConfirmDialog
      title="Classify this tool"
      confirmLabel="Save risk level"
      sending={sending}
      blocked={level === null || !read}
      onCancel={onCancel}
      onConfirm={() => {
        if (level !== null) {
          onClassify(level)
        }
      }}
    >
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
        The hub does not check what a tool really does. This is your judgement. If in doubt, choose SENSITIVE.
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
    </ConfirmDialog>
  )
}
