import { describe, expect, it } from 'vitest'
import { AGENT_LIMITS, matches, SERVER_LIMITS, TOOL_SEARCH_LIMIT } from './limits'

interface Limits {
  maxLength?: number
  minLength?: number
  pattern?: string
  minimum?: number
  maximum?: number
  maxItems?: number
}

interface Spec {
  paths: Record<string, Record<string, { parameters: { name: string; schema: Limits }[] }>>
  components: { schemas: Record<string, { properties: Record<string, Limits> }> }
}

const spec = Object.values(
  import.meta.glob<Spec>('../../openapi/hub.json', { import: 'default', eager: true }),
)[0] as Spec

const fieldsOf = (schema: string) => spec.components.schemas[schema]?.properties ?? {}

describe('limits', () => {
  it.each(['CreateMcpServerRequest', 'UpdateMcpServerRequest'])('are those of %s', (schema) => {
    const fields = fieldsOf(schema)
    expect({
      name: fields.name?.maxLength,
      slug: fields.slug?.pattern,
      baseUrl: fields.baseUrl?.maxLength,
      endpointPath: fields.endpointPath?.maxLength,
      authHeaderName: fields.authHeaderName?.maxLength,
      authSecret: {
        min: fields.authSecret?.minLength,
        max: fields.authSecret?.maxLength,
        pattern: fields.authSecret?.pattern,
      },
    }).toEqual(SERVER_LIMITS)
  })

  it('are those of an agent', () => {
    const fields = fieldsOf('AgentRequest')
    expect({
      name: fields.name?.maxLength,
      slug: fields.slug?.pattern,
      description: fields.description?.maxLength,
      systemPrompt: fields.systemPrompt?.maxLength,
      model: fields.model?.maxLength,
      maxSteps: { min: fields.maxSteps?.minimum },
      tools: fieldsOf('AgentToolsRequest').toolIds?.maxItems,
    }).toEqual(AGENT_LIMITS)
  })

  it('are those of the search for tools', () => {
    const name = spec.paths['/api/v1/tools']?.get?.parameters.find((parameter) => parameter.name === 'name')
    expect(name?.schema.maxLength).toBe(TOOL_SEARCH_LIMIT)
  })

  // As soon as the document has these limits, the UI should use them and not only the highest possible ones.
  it('of the message and the steps are not in the API document', () => {
    expect(fieldsOf('AgentRunRequest').message?.maxLength).toBeUndefined()
    expect(fieldsOf('AgentRequest').maxSteps?.maximum).toBeUndefined()
  })
})

it('applies a pattern to the whole text', () => {
  expect(matches(SERVER_LIMITS.slug, 'my-tools')).toBe(true)
  expect(matches(SERVER_LIMITS.slug, 'my-tools\n')).toBe(false)
  expect(matches(SERVER_LIMITS.slug, 'My tools')).toBe(false)
  expect(matches(SERVER_LIMITS.authSecret.pattern, ' secret ')).toBe(false)
})
