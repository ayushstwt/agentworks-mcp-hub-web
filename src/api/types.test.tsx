import { expect, it } from 'vitest'
import type { Approval } from './types'

it('does not let the compiler accept server text outside of UntrustedText', () => {
  const approval = { toolName: 'x' } as unknown as Approval
  // The type check of the project fails if one of these lines ever becomes valid.
  // @ts-expect-error server text cannot be rendered
  const element = <p>{approval.toolName}</p>
  // @ts-expect-error server text cannot be an attribute
  const attribute = <p title={approval.toolName} />
  expect([element, attribute]).toHaveLength(2)
})
