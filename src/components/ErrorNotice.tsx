import type { ReactNode } from 'react'
import { ApiError } from '../api/errors'
import { UntrustedText } from './UntrustedText'

const EXPLANATIONS: Record<string, string> = {
  E015: 'This agent does not exist. It may have been deleted.',
  E018: 'This run does not exist. It may have been deleted.',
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
