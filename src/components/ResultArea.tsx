import { useEffect, useRef, type ReactNode } from 'react'
import type { Submission } from './form/useSubmit'

/** Gets the focus when an action is over, so that keyboards and screen readers arrive at its result. */
export function ResultArea({ state, children }: { state: Submission<unknown>; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (state.status === 'done' || state.status === 'failed') {
      area.current?.focus()
    }
  }, [state])
  return (
    <div ref={area} tabIndex={-1}>
      {children}
    </div>
  )
}
