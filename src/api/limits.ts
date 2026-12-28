/*
 * The limits of the hub's API document. They are written down here and not read from openapi/hub.json, because the
 * document would then be part of the build. A test compares both.
 */

const SLUG = '[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?'

export const SERVER_LIMITS = {
  name: 120,
  slug: SLUG,
  baseUrl: 2048,
  endpointPath: 512,
  authHeaderName: 100,
  authSecret: { min: 8, max: 4096, pattern: '[!-~]([ -~]*[!-~])?' },
} as const

export const AGENT_LIMITS = {
  name: 120,
  slug: SLUG,
  description: 1000,
  systemPrompt: 8000,
  model: 200,
  maxSteps: { min: 1 },
  tools: 128,
} as const

export const TOOL_SEARCH_LIMIT = 255

/**
 * The highest values that any hub can be configured with. They only count until the hub has said what it accepts, or
 * if it does not say it. It refuses what is above its own setting in any case.
 */
export const CEILINGS = { runMessageChars: 32_000, runSteps: 25, dateRangeDays: 366 } as const

/** The API document leaves out that a pattern applies to the whole text. */
export function matches(pattern: string, text: string): boolean {
  return new RegExp(`^(?:${pattern})$`).test(text)
}
