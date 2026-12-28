import { useId, type ReactNode, type Ref } from 'react'
import { FieldFrame } from '../../components/form/FieldFrame'

interface Props {
  input: Ref<HTMLInputElement>
  problem: ReactNode
  hint: ReactNode
  disabled: boolean
}

/**
 * React never gets to know the value: there is no `value` and no `onChange`, so it is in no state and no property.
 * `new-password` keeps browsers from filling in a saved admin key, which would then be sent to the MCP server.
 */
export function SecretField({ input, problem, hint, disabled }: Props) {
  const id = useId()
  return (
    <FieldFrame id={id} label="Secret" problem={problem} hint={hint}>
      <input
        ref={input}
        id={id}
        type="password"
        autoComplete="new-password"
        autoCapitalize="off"
        spellCheck="false"
        disabled={disabled}
        aria-invalid={problem != null}
        aria-describedby={`${id}-notes`}
      />
    </FieldFrame>
  )
}
