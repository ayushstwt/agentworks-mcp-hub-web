import type { components } from './schema.gen'

type Schemas = components['schemas']

declare const untrusted: unique symbol

/**
 * A text from the server. It is a string at runtime, but the type hides that: React cannot render it, so the
 * compiler rejects every place that forgets UntrustedText.
 */
export interface Untrusted {
  readonly [untrusted]: true
}

/** For lookups and strings that are built from the text. Never render the result: that is what UntrustedText is for. */
export function rawText(text: Untrusted | null | undefined): string {
  return typeof text === 'string' ? text : ''
}

/** A generated type with every free text as Untrusted. What can be missing or null stays as the hub documents it. */
export type Wire<T> = T extends readonly (infer Item)[]
  ? Wire<Item>[]
  : T extends object
    ? { [Key in keyof T]: Wire<T[Key]> }
    : T extends string
      ? string extends T
        ? Untrusted
        : T
      : T

/** The fields that the hub documents as always there and never null. */
type Essential<T> = {
  [Key in keyof T]-?: undefined extends T[Key] ? never : null extends T[Key] ? never : Key
}[keyof T]

export type Approval = Wire<Schemas['ApprovalResponse']>
export type Run = Wire<Schemas['AgentRunResponse']>
export type Step = Wire<Schemas['AgentRunStepResponse']>
export type Agent = Wire<Schemas['AgentResponse']>
export type AgentTool = Wire<Schemas['AgentTool']>
export type McpServer = Wire<Schemas['McpServerResponse']>
export type WireTool = Wire<Schemas['McpToolResponse']>
/**
 * A tool without its definition hash. The hash is what a classification is tied to, so only the dialog in which
 * somebody reads the definition gets it. It is never in a cache.
 *
 * - `ready`: the hub sent a hash
 * - `refresh-first`: the hub has none until the server of the tool is refreshed
 * - `old-hub`: the hub does not know hashes
 */
export type Tool = Omit<WireTool, 'definitionHash'> & { review: 'ready' | 'refresh-first' | 'old-hub' }

/*
 * The fields that the UI cannot do without. The types only repeat what the hub promises, so the client checks that
 * these are there. A missing agentName is no reason to hide a run, so it is not one of them.
 */
export const APPROVAL_FIELDS = [
  'id',
  'runId',
  'agentId',
  'status',
  'toolName',
  'argumentsRedacted',
  'requestedAt',
  'expiresAt',
] as const satisfies readonly Essential<Approval>[]

export const RUN_FIELDS = [
  'id',
  'agentId',
  'status',
  'startedAt',
  'promptTokens',
  'completionTokens',
] as const satisfies readonly Essential<Run>[]

export const STEP_FIELDS = [
  'seq',
  'type',
  'outcome',
  'durationMs',
  'recordedAt',
] as const satisfies readonly Essential<Step>[]

export const AGENT_FIELDS = ['id', 'name'] as const satisfies readonly Essential<Agent>[]

export const AGENT_DETAIL_FIELDS = [
  'id',
  'name',
  'slug',
  'systemPrompt',
  'enabled',
  'tools',
] as const satisfies readonly Essential<Agent>[]

export const AGENT_TOOL_FIELDS = [
  'id',
  'qualifiedName',
  'offered',
] as const satisfies readonly Essential<AgentTool>[]

export const SERVER_FIELDS = [
  'id',
  'name',
  'slug',
  'baseUrl',
  'endpointPath',
  'authSecretSet',
  'status',
  'discoveryComplete',
  'toolCount',
] as const satisfies readonly Essential<McpServer>[]

export const TOOL_FIELDS = [
  'id',
  'serverId',
  'name',
  'qualifiedName',
  'descriptionTruncated',
  'inputSchema',
  'riskLevel',
] as const satisfies readonly Essential<WireTool>[]

export type FieldError = Wire<Schemas['ApiError']>
/** All of it can be missing, because a proxy may answer instead of the hub. */
export type Envelope = Partial<Omit<Wire<Schemas['ApiResponseApprovalResponse']>, 'data'>> & {
  data?: unknown
}

export type ApprovalStatus = Approval['status']
export type ApprovalSort = 'expiresAt' | 'requestedAt'
export type RunStatus = Run['status']
export type StepOutcome = Step['outcome']
export type StepType = Step['type']
export type ServerStatus = McpServer['status']
export type RiskLevel = Tool['riskLevel']
export type ResetReason = NonNullable<Tool['resetReason']>
export type ToolRiskRequest = Schemas['ToolRiskRequest']
export type Limits = Schemas['LimitsResponse']
export type CreateServerRequest = Schemas['CreateMcpServerRequest']
export type UpdateServerRequest = Schemas['UpdateMcpServerRequest']
export type AgentRequest = Schemas['AgentRequest']
export type DecisionRequest = Schemas['ApprovalDecisionRequest']
