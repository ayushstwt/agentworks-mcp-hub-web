import { useState } from 'react'
import { rawText, type Untrusted } from '../api/types'
import { segments } from './visible-text'
import styles from './UntrustedText.module.css'

const COLLAPSED_CHARACTERS = 1_500
const COUNT_FROM = 500

interface Props {
  /** A server text, or one that is built from it. */
  text: Untrusted | string | null | undefined
  /** `block` keeps line breaks and collapses long texts, `inline` marks line breaks. */
  as?: 'inline' | 'block'
  /** Shows everything at once. For texts that somebody decides about. */
  full?: boolean
  /** Name of a block for screen readers. */
  label?: string
}

/**
 * The only way to show a text that comes from the server. It is always plain text, never HTML or a link, and
 * invisible characters are visibly marked.
 */
export function UntrustedText({ text, as = 'inline', full = false, label }: Props) {
  const [expanded, setExpanded] = useState(false)
  const value = typeof text === 'string' ? text : ''
  if (value === '') {
    return <span className={styles.empty}>{typeof text === 'string' ? '(empty)' : '—'}</span>
  }
  if (as === 'inline') {
    return (
      <bdi className={styles.inline}>
        <Marked text={value} multiline={false} />
      </bdi>
    )
  }
  const long = !full && value.length > COLLAPSED_CHARACTERS
  const shown = long && !expanded ? cut(value) : value
  return (
    <div>
      <div
        className={full ? styles.block : `${styles.block} ${styles.scroll}`}
        dir="ltr"
        {...(label !== undefined && { role: 'group', 'aria-label': label })}
        {...(!full && { tabIndex: 0 })}
      >
        <Marked text={shown} multiline />
        {shown !== value && <span aria-hidden="true">…</span>}
      </div>
      {long && (
        <button
          type="button"
          className="link"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Show less' : `Show all ${value.length.toLocaleString('en')} characters`}
        </button>
      )}
      {full && value.length > COUNT_FROM && (
        <p className="hint">{value.length.toLocaleString('en')} characters. Read to the end.</p>
      )}
    </div>
  )
}

/** The same for places that can only hold a string, such as an option of a select. */
export function visibleString(text: Untrusted): string {
  return segments(rawText(text), false)
    .map((segment) => ('text' in segment ? segment.text : `[${segment.code}]`))
    .join('')
}

function Marked({ text, multiline }: { text: string; multiline: boolean }) {
  return segments(text, multiline).map((segment, index) =>
    'text' in segment ? (
      <span key={index}>{segment.text}</span>
    ) : (
      <span key={index} className={styles.marker} title={segment.name}>
        {segment.code}
      </span>
    ),
  )
}

function cut(text: string): string {
  const end = /[\uD800-\uDBFF]/.test(text.charAt(COLLAPSED_CHARACTERS - 1))
    ? COLLAPSED_CHARACTERS - 1
    : COLLAPSED_CHARACTERS
  return text.slice(0, end)
}
