import { expect, it } from 'vitest'
import { devHeaders, productionHeaders } from '../config/security-headers'

it.each([
  ['production', productionHeaders],
  ['development', devHeaders('abc', 5173)],
])('has a strict policy in %s', (_name, headers) => {
  const policy = headers['Content-Security-Policy']
  expect(policy).toContain("default-src 'none'")
  expect(policy).toContain("frame-ancestors 'none'")
  expect(policy).not.toMatch(/unsafe-|\*|https?:|data:/)
  expect(headers['Referrer-Policy']).toBe('no-referrer')
  expect(headers['X-Content-Type-Options']).toBe('nosniff')
})
