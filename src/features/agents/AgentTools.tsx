import { useState } from 'react'
import type { Agent } from '../../api/types'
import type { Submission } from '../../components/form/useSubmit'
import { ResultArea } from '../../components/ResultArea'
import { UntrustedText } from '../../components/UntrustedText'
import { ToolPicker } from './ToolPicker'

const NOTHING: Submission<null> = { status: 'idle' }

export function AgentTools({ agent }: { agent: Agent }) {
  const [choosing, setChoosing] = useState(false)
  const [saved, setSaved] = useState<Submission<null>>(NOTHING)
  return (
    <>
      <h2>Tools</h2>
      <ResultArea state={saved}>
        {saved.status === 'done' && (
          <p role="status" className="notice good">
            <span aria-hidden="true">✓ </span>The tools of the agent were saved.
          </p>
        )}
      </ResultArea>
      {choosing ? (
        <ToolPicker
          id={agent.id}
          onSaved={() => {
            setChoosing(false)
            setSaved({ status: 'done', data: null })
          }}
          onCancel={() => setChoosing(false)}
        />
      ) : (
        <>
          {agent.tools.length === 0 ? (
            <p>This agent has no tools.</p>
          ) : (
            <ul aria-label="Tools of this agent">
              {agent.tools.map((tool) => (
                <li key={tool.id}>
                  <UntrustedText text={tool.qualifiedName} />
                  {!tool.offered && ' (no longer offered by its server, so runs go without it)'}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => {
              setSaved(NOTHING)
              setChoosing(true)
            }}
          >
            Change tools
          </button>
        </>
      )}
    </>
  )
}
