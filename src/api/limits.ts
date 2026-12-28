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

/*
 * Both can be set lower in the configuration of the hub, and its API document has neither. These are the highest
 * values that a hub can be configured with. The hub refuses what is above its own setting.
 */
export const MESSAGE_CEILING = 32_000
export const MAX_STEPS_CEILING = 25

/** The API document leaves out that a pattern applies to the whole text. */
export function matches(pattern: string, text: string): boolean {
  return new RegExp(`^(?:${pattern})$`).test(text)
}
