import type { ReactNode } from 'react'

interface Props {
  /** Of the control, which has to refer to `{id}-notes` as its description. */
  id: string
  label: string
  problem: ReactNode
  hint?: ReactNode
  children: ReactNode
}

export function FieldFrame({ id, label, problem, hint, children }: Props) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      <div id={`${id}-notes`}>
        {problem != null && <p className="error-text">{problem}</p>}
        {hint !== undefined && <p className="hint">{hint}</p>}
      </div>
    </div>
  )
}
