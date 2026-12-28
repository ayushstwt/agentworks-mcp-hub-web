import type { UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'

/**
 * What a form starts with: loaded after the form was opened, and never replaced while somebody fills it in. The hub
 * replaces all settings at once, so older data of an earlier page could undo what somebody else has changed.
 */
export function useSnapshot<T>(query: UseQueryResult<T>): T | undefined {
  const [snapshot, setSnapshot] = useState<{ data: T }>()
  if (snapshot === undefined && query.isSuccess && query.isFetchedAfterMount && !query.isFetching) {
    setSnapshot({ data: query.data })
  }
  return snapshot?.data
}
