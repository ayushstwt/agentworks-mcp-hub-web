import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!./**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

const FORBIDDEN = [
  'dangerouslySetInnerHTML',
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
  'document.write',
  'document.cookie',
  'localStorage.',
  'indexedDB',
  'eval(',
  'new Function',
]

describe('source code', () => {
  it('is found by this test', () => {
    expect(Object.keys(sources)).toContain('../components/UntrustedText.tsx')
  })

  it.each(FORBIDDEN)('never uses %s', (text) => {
    const users = Object.entries(sources).filter(([, source]) => source.includes(text))
    expect(users.map(([file]) => file)).toEqual([])
  })

  it('uses sessionStorage only in the session', () => {
    const users = Object.entries(sources).filter(([, source]) => source.includes('sessionStorage.'))
    expect(users.map(([file]) => file)).toEqual(['../auth/session.ts'])
  })
})
