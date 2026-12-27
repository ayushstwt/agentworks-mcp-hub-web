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

/**
 * A generated type as it really arrives. The hub's document does not say which fields can be missing or null,
 * so all of them can be.
 */
export type Wire<T> = T extends readonly (infer Item)[]
  ? Wire<Item>[]
  : T extends object
    ? { [Key in keyof T]?: Wire<Exclude<T[Key], undefined>> | null }
    : T extends string
      ? string extends T
        ? Untrusted
        : T
      : T

/** With the fields that the UI cannot do without. The client checks that they are there. */
type With<T, Key extends keyof T> = Omit<T, Key> & { [K in Key]-?: NonNullable<T[K]> }

export type WireApproval = Wire<Schemas['ApprovalResponse']>
export type WireRun = Wire<Schemas['AgentRunResponse']>
export type WireAgent = Wire<Schemas['AgentResponse']>

export const APPROVAL_FIELDS = [
  'id',
  'runId',
  'agentId',
  'status',
  'toolName',
  'argumentsRedacted',
  'requestedAt',
  'expiresAt',
] as const satisfies readonly (keyof WireApproval)[]
export type Approval = With<WireApproval, (typeof APPROVAL_FIELDS)[number]>

export const RUN_FIELDS = [
  'id',
  'agentId',
  'status',
  'startedAt',
] as const satisfies readonly (keyof WireRun)[]
export type Run = Omit<With<WireRun, (typeof RUN_FIELDS)[number]>, 'approvals'> & {
  approvals?: Approval[] | null
}

export const AGENT_FIELDS = ['id', 'name'] as const satisfies readonly (keyof WireAgent)[]
export type Agent = With<WireAgent, (typeof AGENT_FIELDS)[number]>

export type Step = Wire<Schemas['AgentRunStepResponse']>
export type FieldError = Wire<Schemas['ApiError']>
export type Envelope = Omit<Wire<Schemas['ApiResponseApprovalResponse']>, 'data'> & { data?: unknown }

export type ApprovalStatus = NonNullable<Schemas['ApprovalResponse']['status']>
export type RunStatus = NonNullable<Schemas['AgentRunResponse']['status']>
export type StepOutcome = NonNullable<Schemas['AgentRunStepResponse']['outcome']>
export type StepType = NonNullable<Schemas['AgentRunStepResponse']['type']>
export type DecisionRequest = Schemas['ApprovalDecisionRequest']
