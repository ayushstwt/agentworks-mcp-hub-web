import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import styles from './ConfirmDialog.module.css'

interface Props {
  title: string
  confirmLabel: string
  danger?: boolean
  sending: boolean
  /** Whether something in the dialog still has to be done first. */
  blocked?: boolean
  onConfirm: () => void
  onCancel: () => void
  children: ReactNode
}

/** A native modal dialog: the browser keeps the focus inside and gives it back afterwards. */
export function ConfirmDialog(props: Props) {
  const {
    title,
    confirmLabel,
    danger = false,
    sending,
    blocked = false,
    onConfirm,
    onCancel,
    children,
  } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const titleId = useId()

  // A layout effect, because its cleanup runs while the dialog is still in the page. Closing it later would not give
  // the focus back.
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    // Not on the confirm button, so that a stray Enter decides nothing.
    cancel.current?.focus({ preventScroll: true })
    // Opening scrolls to the first control, past the text that somebody has to read before.
    if (element) {
      element.scrollTop = 0
    }
    return () => element?.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // The Escape key. The dialog is closed by removing it.
        event.preventDefault()
        if (!sending) {
          onCancel()
        }
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <div className={styles.content}>{children}</div>
      <div className="actions">
        <button ref={cancel} type="button" disabled={sending} onClick={onCancel}>
          Go back
        </button>
        <button
          type="button"
          className={danger ? 'danger' : 'primary'}
          disabled={sending || blocked}
          onClick={onConfirm}
        >
          {sending ? 'Sending…' : confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
