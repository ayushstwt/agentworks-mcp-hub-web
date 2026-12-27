import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Untrusted } from '../api/types'
import { HOSTILE } from '../test/fixtures'
import { UntrustedText, visibleString } from './UntrustedText'

describe('UntrustedText', () => {
  it.each(['inline', 'block'] as const)('shows markup as text (%s)', (as) => {
    const { container } = render(<UntrustedText as={as} text={HOSTILE} />)
    expect(container).toHaveTextContent('<script>window.pwned=1</script><img src=x onerror="window.pwned=2">')
    expect(container.querySelector('script, img, a')).toBeNull()
    expect(window).not.toHaveProperty('pwned')
  })

  it.each([
    ['\u202E', 'U+202E'],
    ['\u2066', 'U+2066'],
    ['\u200B', 'U+200B'],
    ['\u200F', 'U+200F'],
    ['\uFEFF', 'U+FEFF'],
    ['\u00A0', 'U+00A0'],
    ['\u0000', 'U+0000'],
    ['\u001B', 'U+001B'],
    ['\u2028', 'U+2028'],
    ['\u3164', 'U+3164'],
    ['\uE000', 'U+E000'],
    ['\uD800', 'U+D800'],
    ['\u{E0041}', 'U+E0041'],
  ])('marks %j', (character, code) => {
    const { container } = render(<UntrustedText text={`a${character}b`} />)
    expect(container).toHaveTextContent(`a${code}b`)
    expect(container.textContent).not.toContain(character)
  })

  it('leaves normal letters of every language alone', () => {
    const text = 'Grüße, 你好, שלום, नमस्ते, 😀 {"a": 1}'
    const { container } = render(<UntrustedText text={text} />)
    expect(container.textContent).toBe(text)
  })

  it('keeps line breaks in blocks and marks them in a line', () => {
    const block = render(<UntrustedText as="block" text={'a\r\nb\tc'} />)
    expect(block.container.textContent).toBe('a\r\nb\tc')
    block.unmount()
    const inline = render(<UntrustedText text={'a\nb'} />)
    expect(inline.container.textContent).toBe('aU+000Ab')
  })

  it('collapses a very long text until somebody wants to see it', async () => {
    const text = 'x'.repeat(50_000) + 'END'
    const { container } = render(<UntrustedText as="block" text={text} />)
    expect(container).not.toHaveTextContent('END')
    await userEvent.click(screen.getByRole('button', { name: 'Show all 50,003 characters' }))
    expect(container).toHaveTextContent(/xEND/)
  })

  it('never hides a part of a text that somebody decides about', () => {
    const { container } = render(<UntrustedText as="block" full text={'x'.repeat(4_000) + 'END'} />)
    expect(container).toHaveTextContent('xEND')
    expect(screen.queryByRole('button')).toBeNull()
    expect(container).toHaveTextContent('4,003 characters')
  })

  it('tells an empty text from a missing one', () => {
    const { container, rerender } = render(<UntrustedText text="" />)
    expect(container).toHaveTextContent('(empty)')
    rerender(<UntrustedText text={null} />)
    expect(container).toHaveTextContent('—')
  })

  it('marks characters in plain strings, too', () => {
    expect(visibleString('a\u202Eb' as unknown as Untrusted)).toBe('a[U+202E]b')
  })
})
