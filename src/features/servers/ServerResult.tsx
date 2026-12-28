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

/** The hub only names these tools in the answer to the request that reset them. */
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
      <p>
        Their definition, or the address or header of their server, changed. Read and classify them again,
        then give them back to the agents. A change is not always visible: the hub also looks at behaviour
        hints and at the end of long descriptions, which it does not show. This list is only shown now.
      </p>
    </div>
  )
}
