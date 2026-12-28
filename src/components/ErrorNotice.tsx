import type { ReactNode } from 'react'
import { ApiError } from '../api/errors'
import { UntrustedText } from './UntrustedText'

const EXPLANATIONS: Record<string, string> = {
  E002: 'This server does not exist. It may have been deleted.',
  E003: 'Another server already has this name or slug.',
  E005: 'The hub did not accept some of the values.',
  E007: 'The address of the server is not valid.',
  E008: 'The hub is not allowed to connect to this address. Internal hosts have to be listed in its configuration, and it can be set up to allow listed hosts only.',
  E011: 'Somebody else changed this server at the same time. Look at it again before you repeat this.',
  E015: 'This agent does not exist. It may have been deleted.',
  E016: 'Another agent already has this slug.',
  E017: 'This tool does not exist, or its server no longer offers it.',
  E018: 'This run does not exist. It may have been deleted.',
  E019: 'Some of the tools cannot be given to an agent, so nothing was changed.',
  E020: 'The agent is disabled, so the run was not started.',
  E021: 'Too many runs are going on, so this one was not started. Try again when one of them is over.',
  E022: 'The model provider is not available or not set up, so the run was not started.',
  E027: 'This approval does not exist. It may have been deleted together with its run.',
  E028: 'This approval was already decided or cancelled. Your decision was not saved.',
  E029: 'This approval expired before your decision arrived. The call is not executed and the run has failed.',
  E031: 'This run is not waiting for an approval any more, so it cannot be cancelled.',
}

interface Props {
  error: unknown
  title: string
  children?: ReactNode
}

export function ErrorNotice({ error, title, children }: Props) {
  const details = error instanceof ApiError ? error : null
  return (
    <div role="alert" className="notice bad">
      <strong>
        <span aria-hidden="true">✕ </span>
        {title}
      </strong>
      <p>{explain(details)}</p>
      {details?.serverMessage && (
        <p className="hint">
          Answer of the hub: <UntrustedText text={details.serverMessage} />
          {details.code !== undefined && (
            <>
              {' '}
              (<UntrustedText text={details.code} />)
            </>
          )}
        </p>
      )}
      {details !== null && details.fieldErrors.length > 0 && (
        <ul>
          {details.fieldErrors.map((item, index) => (
            <li key={index}>
              <UntrustedText text={item.field} />: <UntrustedText text={item.message} />
            </li>
          ))}
        </ul>
      )}
      {children}
    </div>
  )
}

function explain(error: ApiError | null): string {
  if (error?.kind === 'network') {
    return 'The hub cannot be reached.'
  }
  if (error?.kind === 'http') {
    return EXPLANATIONS[error.code ?? ''] ?? 'The hub refused the request.'
  }
  return 'The hub gave an unexpected answer.'
}
