/**
 * Everything that is invisible or can make a text look different from what it is: control, zero-width and
 * bidirectional characters, unusual spaces, and letters that show nothing. The hub escapes the same set, but only
 * in some of its texts.
 */
const HIDDEN =
  // Single code points are meant here, not combined characters.
  // eslint-disable-next-line no-misleading-character-class
  /[[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180F\u2800\u3164\uFE00-\uFE0F\uFFA0\u{E0100}-\u{E01EF}]--[\u0020]]/v

const NAMES: Record<string, string> = {
  'U+0000': 'null',
  'U+0009': 'tab',
  'U+000A': 'line break',
  'U+000D': 'carriage return',
  'U+001B': 'escape',
  'U+00A0': 'no-break space',
  'U+00AD': 'soft hyphen',
  'U+061C': 'Arabic letter mark',
  'U+200B': 'zero-width space',
  'U+200C': 'zero-width non-joiner',
  'U+200D': 'zero-width joiner',
  'U+200E': 'left-to-right mark',
  'U+200F': 'right-to-left mark',
  'U+2028': 'line separator',
  'U+2029': 'paragraph separator',
  'U+202A': 'left-to-right embedding',
  'U+202B': 'right-to-left embedding',
  'U+202C': 'end of text direction change',
  'U+202D': 'left-to-right override',
  'U+202E': 'right-to-left override',
  'U+2060': 'word joiner',
  'U+2066': 'left-to-right isolate',
  'U+2067': 'right-to-left isolate',
  'U+2068': 'first strong isolate',
  'U+2069': 'end of isolate',
  'U+FE0F': 'emoji style',
  'U+FEFF': 'byte order mark',
}

export type Segment = { text: string } | { code: string; name: string }

/** @param multiline whether line breaks and tabs are shown as such and not marked */
export function segments(text: string, multiline: boolean): Segment[] {
  const result: Segment[] = []
  let plain = ''
  const characters = [...text]
  characters.forEach((character, index) => {
    const layout =
      multiline &&
      (character === '\n' || character === '\t' || (character === '\r' && characters[index + 1] === '\n'))
    if (layout || !HIDDEN.test(character)) {
      plain += character
      return
    }
    if (plain !== '') {
      result.push({ text: plain })
      plain = ''
    }
    const code = `U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`
    result.push({ code, name: NAMES[code] ?? 'invisible character' })
  })
  if (plain !== '') {
    result.push({ text: plain })
  }
  return result
}
