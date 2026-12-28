import type { McpServer } from '../../api/types'
import { UntrustedText } from '../../components/UntrustedText'

/** What a check of the server found out. */
export function RefreshResult({ server }: { server: McpServer }) {
  const good = server.status === 'REACHABLE' && server.discoveryComplete
  return (
    <>
      <div role="status" className={`notice ${good ? 'good' : 'wait'}`}>
        <strong>
          <span aria-hidden="true">{good ? '✓' : '⚠'} </span>
          {good
            ? 'The hub has read all tools of '
            : server.status === 'REACHABLE'
              ? 'The hub could not read all tools of '
              : 'The hub could not use the server '}
          <UntrustedText text={server.name} />
        </strong>
        {server.lastError != null && (
          <p>
            <UntrustedText text={server.lastError} />
          </p>
        )}
        {!good && <p>Tools that are missing from such a check stay in the catalog.</p>}
      </div>
      <ResetTools server={server} />
    </>
  )
}

/** Also names changed tools that had no risk level to lose, for which the hub records no reset. */
export function ResetTools({ server }: { server: McpServer }) {
  const reset = server.resetTools ?? []
  if (reset.length === 0) {
    return null
  }
  return (
    <div role="status" className="notice wait">
      <strong>
        <span aria-hidden="true">⚠ </span>These tools were reset to UNCLASSIFIED and taken away from all
        agents
      </strong>
      <ul>
        {reset.map((name, index) => (
          <li key={index}>
            <UntrustedText text={name} />
          </li>
        ))}
      </ul>
      {server.status === 'NEVER_CHECKED' ? (
        <p>
          The address or header of their server changed. They cannot be classified before the hub has read
          them there: choose "Read tools again" on the page of the server first. Then read and classify them,
          and give them back to the agents.
        </p>
      ) : (
        <p>
          Their definition changed. Read and classify them again, then give them back to the agents. A change
          is not always visible: the hub also looks at behaviour hints and at the end of long descriptions,
          which it does not show.
        </p>
      )}
    </div>
  )
}
