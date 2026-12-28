import { useId, type ReactNode } from 'react'
import { UntrustedText } from '../UntrustedText'
import { segments } from '../visible-text'
import { FieldFrame } from './FieldFrame'

interface Props {
  label: string
  value: string
  onChange: (value: string) => void
  problem: ReactNode
  hint?: ReactNode
  /** Makes it a textarea. */
  rows?: number
  inputMode?: 'numeric' | 'url'
  disabled?: boolean
}

/**
 * Too long texts are not cut while they are pasted, because nobody would notice. The form refuses them instead.
 */
export function TextField({ label, value, onChange, problem, hint, rows, inputMode, disabled }: Props) {
  const id = useId()
  const control = {
    id,
    value,
    disabled,
    autoComplete: 'off',
    spellCheck: rows !== undefined,
    'aria-invalid': problem != null,
    'aria-describedby': `${id}-notes`,
  }
  return (
    <FieldFrame id={id} label={label} problem={problem} hint={hint}>
      {rows === undefined ? (
        <input
          {...control}
          type="text"
          autoCapitalize="none"
          inputMode={inputMode}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <textarea {...control} rows={rows} onChange={(event) => onChange(event.target.value)} />
      )}
      {hasHidden(value, rows !== undefined) && (
        <div className="notice wait">
          <strong>
            <span aria-hidden="true">⚠ </span>This text has characters that you cannot see in the field
          </strong>
          <UntrustedText as="block" label={`${label} with hidden characters marked`} text={value} />
        </div>
      )}
    </FieldFrame>
  )
}

function hasHidden(text: string, multiline: boolean): boolean {
  return segments(text, multiline).some((segment) => 'code' in segment)
}
