import { expect, expectTypeOf, it } from 'vitest'
import type { Approval, Run, Step, Untrusted } from './types'

it('does not let the compiler accept server text outside of UntrustedText', () => {
  const approval = { toolName: 'x' } as unknown as Approval
  // The type check of the project fails if one of these lines ever becomes valid.
  // @ts-expect-error server text cannot be rendered
  const element = <p>{approval.toolName}</p>
  // @ts-expect-error server text cannot be an attribute
  const attribute = <p title={approval.toolName} />
  expect([element, attribute]).toHaveLength(2)
})

it('keeps what the hub documents as missing or null', () => {
  // Checked by the compiler, not when the test runs.
  expectTypeOf<Run['finishedAt']>().toEqualTypeOf<Untrusted | null>()
  expectTypeOf<Run['agentName']>().toEqualTypeOf<Untrusted>()
  expectTypeOf<Step['approvalId']>().toEqualTypeOf<number | null>()
  expectTypeOf<Approval['arguments']>().toEqualTypeOf<Untrusted | null>()
  expectTypeOf<Approval['agentName']>().toEqualTypeOf<Untrusted | undefined>()
  expectTypeOf<Approval['status']>().toEqualTypeOf<
    'PENDING' | 'APPROVED' | 'DENIED' | 'EXPIRED' | 'CANCELLED'
  >()
})
