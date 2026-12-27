import { expect, it } from 'vitest'
import { parseIdleMinutes } from './idle-minutes'

it.each([
  [undefined, 15],
  ['', 15],
  ['1', 1],
  ['120', 120],
])('reads %j as %i minutes', (value, minutes) => {
  expect(parseIdleMinutes(value)).toBe(minutes)
})

it.each(['0', '121', '-5', '1.5', 'never', '15m'])('refuses %s', (value) => {
  expect(() => parseIdleMinutes(value)).toThrow('from 1 to 120')
})
