import { useEffect, useRef, type ReactNode } from 'react'
import { ApiError } from '../../api/errors'
import { matches } from '../../api/limits'
import { rawText } from '../../api/types'
import { UntrustedText } from '../UntrustedText'

/** What is wrong with each field, found before anything is sent. Without entries, all is well. */
export type Problems = Record<string, string | null>

export const hasProblem = (problems: Problems) => Object.values(problems).some((problem) => problem !== null)

export function checkText(value: string, max: number, { required = false } = {}): string | null {
  if (required && value.trim() === '') {
    return 'Enter a value.'
  }
  return value.length > max
    ? `At most ${max.toLocaleString('en')} characters are allowed. This has ${value.length.toLocaleString('en')}.`
    : null
}

export function checkSlug(value: string, pattern: string): string | null {
  return matches(pattern, value) ? null : 'Use 1 to 63 lowercase letters, digits or inner hyphens.'
}

/** Codes without details per field, and the fields that they are about. */
type CodeProblems = Record<string, { fields: string[]; text: string }>

/** The problem of a field: what this page found itself, otherwise what the hub said about it. */
export function problemOf(
  field: string,
  local: Problems,
  error: unknown,
  codes: CodeProblems = {},
): ReactNode {
  if (local[field] != null) {
    return local[field]
  }
  if (!(error instanceof ApiError)) {
    return null
  }
  const messages = error.fieldErrors.filter((item) => rawText(item.field) === field)
  if (messages.length > 0) {
    return messages.map((item, index) => (
      <span key={index}>
        <UntrustedText text={item.message} />{' '}
      </span>
    ))
  }
  const code = codes[error.code ?? '']
  return code?.fields.includes(field) ? code.text : null
}

/** Moves the focus to the first field with a problem whenever a check of the form found one. */
export function useFocusOnProblem(local: Problems) {
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (hasProblem(local)) {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    }
  }, [local])
  return form
}
