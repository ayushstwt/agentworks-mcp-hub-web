import { useQuery } from '@tanstack/react-query'
import { checked, request } from './client'
import { ApiError } from './errors'
import { CEILINGS } from './limits'
import { keys } from './queries'
import type { Limits } from './types'

type Values = Record<keyof Limits, number>

const FIELDS = ['runMessageChars', 'runSteps', 'dateRangeDays'] as const satisfies readonly (keyof Limits)[]

/** What this hub accepts, or the highest possible values as long as that is not known. */
export function useLimits(): Values & { fromHub: boolean } {
  const { data } = useQuery({
    queryKey: keys.limits,
    // They only change when the hub is started again.
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => valuesOf((await request('/api/v1/limits', { signal })).data),
  })
  return data === undefined ? { ...CEILINGS, fromHub: false } : { ...data, fromHub: true }
}

function valuesOf(data: unknown): Values {
  const limits = checked<Limits>(data, FIELDS)
  const valueOf = (field: keyof Limits) => {
    const { configured, ceiling } = limits[field]
    // A limit that makes no sense would lock a form.
    if (!Number.isInteger(configured) || configured < 1 || configured > ceiling) {
      throw new ApiError('invalid')
    }
    return configured
  }
  return {
    runMessageChars: valueOf('runMessageChars'),
    runSteps: valueOf('runSteps'),
    dateRangeDays: valueOf('dateRangeDays'),
  }
}
