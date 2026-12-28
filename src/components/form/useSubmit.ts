import { useCallback, useEffect, useRef, useState } from 'react'

export type Submission<T> =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'failed'; error: unknown }
  | { status: 'done'; data: T }

/**
 * Sends something once: never twice at the same time and never again on its own. It only remembers how it went, not
 * what was sent. A mutation of TanStack Query would keep that in its cache, where a secret must not be.
 *
 * @param once for forms that are left after a success. The next page needs a moment to appear, and until then another
 * click must not send the form again.
 */
export function useSubmit<T>({ once = false } = {}) {
  const [state, setState] = useState<Submission<T>>({ status: 'idle' })
  // State changes too late to stop a second click that comes right after the first.
  const busy = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const submit = useCallback(
    async (send: () => Promise<T>, onDone?: (data: T) => void) => {
      if (busy.current) {
        return
      }
      busy.current = true
      setState({ status: 'sending' })
      let result: Submission<T>
      try {
        result = { status: 'done', data: await send() }
      } catch (error) {
        result = { status: 'failed', error }
      }
      busy.current = once && result.status === 'done'
      // Somebody who has left the page must not be taken somewhere else.
      if (mounted.current) {
        setState(result)
        if (result.status === 'done') {
          onDone?.(result.data)
        }
      }
    },
    [once],
  )

  return { state, submit, sending: state.status === 'sending' || (once && state.status === 'done') }
}
