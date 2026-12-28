import { http, HttpResponse } from 'msw'
import type { components } from '../api/schema.gen'

type Schemas = components['schemas']
type Approval = Schemas['ApprovalResponse']
type Run = Schemas['AgentRunResponse']
type Step = Schemas['AgentRunStepResponse']
type McpServer = Schemas['McpServerResponse']
type Tool = Schemas['McpToolResponse']
type Agent = Schemas['AgentResponse']

/** The time in every test. Only tests with fake timers let it pass. */
export const NOW = Date.parse('2026-01-15T10:20:00Z')

export const HASH = 'a1'.repeat(32)
export const OTHER_HASH = 'b2'.repeat(32)

export const TEST_KEY = 'test-admin-key'

/** Markup, a script link and characters that reverse or hide text. */
export const HOSTILE =
  '<script>window.pwned=1</script><img src=x onerror="window.pwned=2">\u202Etxt.exe\u202C zero\u200Bwidth'

export const VERY_LONG = 'x'.repeat(20_000)

/** As it is in a run and in the answer to a decision. */
export function approval(values: Partial<Approval> = {}): Approval {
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
    // Not a whole minute, or the minutes shown depend on how fast the test renders.
    expiresAt: new Date(Date.now() + 19.5 * 60_000).toISOString(),
    decidedAt: null,
    decidedBy: null,
    decisionReason: null,
    executedAt: null,
    ...values,
  }
}

/** As it is in the list of approvals. */
export function listedApproval(values: Partial<Approval> = {}): Approval {
  return approval({ agentName: 'Mail agent', ...values })
}

/** With the fields that only a single approval has. */
export function approvalDetail(values: Partial<Approval> = {}): Approval {
  return listedApproval({
    runInputMessage: 'Mail the result to test@example.com',
    untrustedToolDescription: 'Sends an email',
    ...values,
  })
}

export function run(values: Partial<Run> = {}): Run {
  return {
    id: 100,
    agentId: 1,
    agentName: 'Mail agent',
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

export function step(values: Partial<Step>): Step {
  return {
    seq: 1,
    type: 'MODEL_CALL',
    toolId: null,
    toolName: null,
    outcome: 'SUCCESS',
    durationMs: 640,
    recordedAt: '2026-01-15T10:15:31Z',
    approvalId: null,
    ...values,
  }
}

export function mcpServer(values: Partial<McpServer> = {}): McpServer {
  return {
    id: 3,
    name: 'Mail server',
    slug: 'mail',
    baseUrl: 'https://mail.test',
    endpointPath: '/mcp',
    transport: 'STREAMABLE_HTTP',
    protocol: 'LEGACY',
    authHeaderName: 'Authorization',
    authSecretSet: true,
    status: 'REACHABLE',
    lastCheckedAt: '2026-01-15T10:15:30Z',
    lastError: null,
    discoveryComplete: true,
    toolCount: 2,
    createdOn: '2026-01-15T10:15:30Z',
    updatedOn: '2026-01-15T10:15:30Z',
    ...values,
  }
}

export function tool(values: Partial<Tool> = {}): Tool {
  return {
    id: 11,
    serverId: 3,
    name: 'send_email',
    qualifiedName: 'mail.send_email',
    title: 'Send email',
    description: 'Sends an email to one recipient.',
    descriptionTruncated: false,
    inputSchema: { type: 'object', properties: { to: { type: 'string' } } },
    riskLevel: 'UNCLASSIFIED',
    definitionHash: HASH,
    discoveredAt: '2026-01-15T10:15:30Z',
    removedAt: null,
    resetAt: null,
    resetReason: null,
    ...values,
  }
}

export function agent(values: Partial<Agent> = {}): Agent {
  return {
    id: 1,
    name: 'Mail agent',
    slug: 'mail-agent',
    description: 'Sends mails',
    systemPrompt: 'You send mails.',
    model: null,
    maxSteps: null,
    enabled: true,
    tools: [{ id: 11, qualifiedName: 'mail.send_email', offered: true }],
    createdOn: '2026-01-15T10:15:30Z',
    updatedOn: '2026-01-15T10:15:30Z',
    ...values,
  }
}

/**
 * Holds an answer back until a test opens it. Without that, a fast answer can arrive between two clicks, and then the
 * second one is not a double click any more.
 */
export function gate() {
  let open = () => {}
  const opened = new Promise<void>((resolve) => (open = resolve))
  return { opened, open: () => open() }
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

export const limits = (runMessageChars = 8000, runSteps = 8, dateRangeDays = 90) => ({
  runMessageChars: { configured: runMessageChars, ceiling: 32_000 },
  runSteps: { configured: runSteps, ceiling: 25 },
  dateRangeDays: { configured: dateRangeDays, ceiling: 366 },
})

export const unauthorized = () => failure(401, 'E004', 'Authentication required')

/** Only the filter of the run list needs it. */
export const agentsHandler = (...agents: { id: number; name: string }[]) =>
  http.get('/api/v1/agents', () => listOf(agents.length > 0 ? agents : [{ id: 1, name: 'Mail agent' }]))
