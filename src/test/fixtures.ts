import { http, HttpResponse } from 'msw'
import type { components } from '../api/schema.gen'

type Schemas = components['schemas']
/** As the hub sends it: a field can be null, which its document does not say. */
type Json<T> = { [Key in keyof T]?: T[Key] | null }

export const TEST_KEY = 'test-admin-key'

/** Markup, a script link and characters that reverse or hide text. */
export const HOSTILE =
  '<script>window.pwned=1</script><img src=x onerror="window.pwned=2">\u202Etxt.exe\u202C zero\u200Bwidth'

export function approval(values: Json<Schemas['ApprovalResponse']> = {}): Json<Schemas['ApprovalResponse']> {
  return {
    id: 7,
    runId: 100,
    agentId: 1,
    status: 'PENDING',
    toolId: 11,
    toolName: 'mail.send_email',
    serverSlug: 'mail',
    arguments: '{"to":"test@example.com","body":"5"}',
    argumentsRedacted: false,
    requestedAt: new Date(Date.now() - 60_000).toISOString(),
    expiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
    decidedAt: null,
    decidedBy: null,
    decisionReason: null,
    executedAt: null,
    ...values,
  }
}

/** With the fields that only a single approval has. */
export function approvalDetail(values: Json<Schemas['ApprovalResponse']> = {}) {
  return approval({
    agentName: 'Mail agent',
    runInputMessage: 'Mail the result to test@example.com',
    untrustedToolDescription: 'Sends an email',
    ...values,
  })
}

export function run(
  values: Json<Omit<Schemas['AgentRunResponse'], 'steps' | 'approvals'>> & {
    steps?: Json<Schemas['AgentRunStepResponse']>[]
    approvals?: Json<Schemas['ApprovalResponse']>[]
  } = {},
) {
  return {
    id: 100,
    agentId: 1,
    status: 'COMPLETED',
    inputMessage: 'What is 17 plus 25?',
    finalAnswer: '17 plus 25 is 42.',
    errorCode: null,
    promptTokens: 310,
    completionTokens: 54,
    startedAt: '2026-01-15T10:15:30Z',
    finishedAt: '2026-01-15T10:15:32Z',
    ...values,
  }
}

export function step(values: Json<Schemas['AgentRunStepResponse']>): Json<Schemas['AgentRunStepResponse']> {
  return {
    seq: 1,
    type: 'MODEL_CALL',
    toolId: null,
    toolName: null,
    outcome: 'SUCCESS',
    durationMs: 640,
    recordedAt: '2026-01-15T10:15:31Z',
    ...values,
  }
}

export function ok(data: unknown, timestamp = new Date().toISOString()) {
  return HttpResponse.json({ status: 'success', message: 'OK', data, timestamp })
}

export function listOf(items: unknown[], page = 0, totalPages = 1, totalItems = items.length) {
  return HttpResponse.json({
    status: 'success',
    message: 'OK',
    data: items,
    metadata: { currentPage: page, pageSize: 20, totalPages, totalItems },
    timestamp: new Date().toISOString(),
  })
}

export function failure(status: number, errorCode: string, message: string, errors?: Schemas['ApiError'][]) {
  return HttpResponse.json(
    { status: 'error', message, errorCode, data: null, ...(errors && { errors }), path: '/api/v1/x' },
    { status },
  )
}

export const unauthorized = () => failure(401, 'E004', 'Authentication required')

export const agentsHandler = (...agents: { id: number; name: string }[]) =>
  http.get('/api/v1/agents', () => listOf(agents.length > 0 ? agents : [{ id: 1, name: 'Mail agent' }]))
