import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { checked, checkedList, request, type ApiPath, type Page } from './client'
import { ApiError } from './errors'
import type { Paging } from '../components/params'
import {
  AGENT_FIELDS,
  APPROVAL_FIELDS,
  RUN_FIELDS,
  STEP_FIELDS,
  type Agent,
  type Approval,
  type ApprovalSort,
  type ApprovalStatus,
  type DecisionRequest,
  type Run,
  type RunStatus,
  type Step,
} from './types'

export const POLL_MS = 10_000
export const POLL_RUNNING_MS = 3_000

const LOAD_PAGE_SIZE = 100
const MAX_LOAD_PAGES = 10
/** The most items that `loadAll` gives. */
export const MAX_LOADED = LOAD_PAGE_SIZE * MAX_LOAD_PAGES

export interface RunFilters {
  status: RunStatus | null
  agentId: number | null
  /** UTC days as YYYY-MM-DD, both included. The hub wants both or none. */
  days: { from: string; to: string } | null
}

export type LoadedRun = Run & { steps: Step[]; approvals: Approval[] }

export interface Listed<T> {
  items: T[]
  page: Page
  clockOffsetMs: number
}

/** Query keys only hold ids, filters and page numbers. The admin key must never be part of one. */
export const keys = {
  approvals: ['approvals'] as const,
  approvalList: (filter: string, { page, size }: Paging) =>
    ['approvals', 'list', filter, page, size] as const,
  approval: (id: number) => ['approvals', 'detail', id] as const,
  runs: ['runs'] as const,
  runList: (filter: string, { page, size }: Paging) => ['runs', 'list', filter, page, size] as const,
  run: (id: number) => ['runs', 'detail', id] as const,
  allAgents: ['agents', 'all'] as const,
  agentList: ({ page, size }: Paging) => ['agents', 'list', page, size] as const,
  agent: (id: number) => ['agents', 'detail', id] as const,
  allServers: ['servers', 'all'] as const,
  serverList: ({ page, size }: Paging) => ['servers', 'list', page, size] as const,
  server: (id: number) => ['servers', 'detail', id] as const,
  allTools: ['tools', 'all'] as const,
  serverTools: (id: number) => ['tools', 'server', id] as const,
  toolList: (filter: string, { page, size }: Paging) => ['tools', 'list', filter, page, size] as const,
  limits: ['limits'] as const,
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // The hub can be on this computer, so being offline says nothing.
        networkMode: 'always',
        retry: (failures, error) => failures < 1 && error instanceof ApiError && error.kind === 'network',
        retryDelay: 1_000,
      },
      // Nothing that changes something is ever repeated on its own.
      mutations: { networkMode: 'always', retry: false },
    },
  })
}

export async function list<T>(
  path: ApiPath,
  fields: readonly string[],
  signal?: AbortSignal,
): Promise<Listed<T>> {
  const { data, page, clockOffsetMs } = await request(path, { ...(signal && { signal }) })
  const items = checkedList<T>(data, fields)
  return { items, page: page ?? { number: 0, totalPages: 1, totalItems: items.length }, clockOffsetMs }
}

/** The items of all pages, for choosing among them. */
export async function loadAll<T>(
  path: ApiPath,
  filter: string,
  fields: readonly string[],
  signal?: AbortSignal,
): Promise<{ items: T[]; complete: boolean }> {
  const items: T[] = []
  let totalPages = 1
  for (let page = 0; page < totalPages && page < MAX_LOAD_PAGES; page++) {
    const result = await list<T>(pathOf(path, filter, { page, size: LOAD_PAGE_SIZE }), fields, signal)
    items.push(...result.items)
    totalPages = result.page.totalPages
  }
  return { items, complete: totalPages <= MAX_LOAD_PAGES }
}

/**
 * Sends a change once. What is on the screen may be outdated afterwards, whatever the answer was. Nothing of the
 * request is kept, unlike in a mutation of TanStack Query, which holds its variables in a cache.
 */
export async function write(
  client: QueryClient,
  path: ApiPath,
  options: Parameters<typeof request>[1],
  gone?: readonly unknown[],
): Promise<unknown> {
  try {
    return (await request(path, options)).data
  } finally {
    void client.invalidateQueries({ predicate: ({ queryKey }) => !isSameKey(queryKey, gone) })
  }
}

function isSameKey(key: readonly unknown[], other: readonly unknown[] | undefined): boolean {
  return (
    other !== undefined && key.length === other.length && key.every((part, index) => part === other[index])
  )
}

/** One page of a filtered list. `filter` is a query string without the paging. */
export function pathOf(path: ApiPath, filter: string, { page, size }: Paging) {
  return `${path}?${filter === '' ? '' : `${filter}&`}page=${page}&size=${size}` as const
}

export function useApprovals(status: ApprovalStatus | null, sort: ApprovalSort, paging: Paging) {
  const filter = new URLSearchParams({ ...(status !== null && { status }), sort }).toString()
  return useQuery({
    queryKey: keys.approvalList(filter, paging),
    queryFn: ({ signal }) =>
      list<Approval>(pathOf('/api/v1/approvals', filter, paging), APPROVAL_FIELDS, signal),
    // Pauses while the tab is hidden, which is the default of refetchInterval.
    refetchInterval: POLL_MS,
    // Keeps the old page visible while the next one loads, but never the rows of another filter.
    placeholderData: (previous, query) => (query?.queryKey[2] === filter ? previous : undefined),
  })
}

export function useApproval(id: number) {
  return useQuery({
    queryKey: keys.approval(id),
    queryFn: async ({ signal }) => {
      const { data, clockOffsetMs } = await request(`/api/v1/approvals/${id}`, { signal })
      return { approval: checked<Approval>(data, APPROVAL_FIELDS), clockOffsetMs }
    },
    refetchInterval: ({ state }) => {
      const approval = state.data?.approval
      const open =
        approval?.status === 'PENDING' || (approval?.status === 'APPROVED' && approval.executedAt == null)
      return open ? POLL_MS : false
    },
  })
}

/** All agents to choose from. Deleted ones are not among them. */
export function useAgents() {
  return useQuery({
    queryKey: keys.allAgents,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { items, complete } = await loadAll<Agent>('/api/v1/agents', '', AGENT_FIELDS, signal)
      return { agents: items, complete }
    },
  })
}

export function useRuns({ status, agentId, days }: RunFilters, paging: Paging) {
  const filter = new URLSearchParams({
    ...(status !== null && { status }),
    ...(agentId !== null && { agentId: String(agentId) }),
    ...days,
  }).toString()
  return useQuery({
    queryKey: keys.runList(filter, paging),
    queryFn: ({ signal }) => list<Run>(pathOf('/api/v1/runs', filter, paging), RUN_FIELDS, signal),
    refetchInterval: POLL_MS,
    placeholderData: (previous, query) => (query?.queryKey[2] === filter ? previous : undefined),
  })
}

/** A run with everything in it that lists leave out. */
export function loadedRun(data: unknown): LoadedRun {
  const run = checked<Run>(data, RUN_FIELDS)
  return {
    ...run,
    steps: checkedList<Step>(run.steps ?? [], STEP_FIELDS),
    approvals: checkedList<Approval>(run.approvals ?? [], APPROVAL_FIELDS),
  }
}

export function useRun(id: number) {
  return useQuery({
    queryKey: keys.run(id),
    queryFn: async ({ signal }) => {
      const { data, clockOffsetMs } = await request(`/api/v1/runs/${id}`, { signal })
      return { run: loadedRun(data), clockOffsetMs }
    },
    refetchInterval: ({ state }) => {
      const status = state.data?.run.status
      return status === 'RUNNING' ? POLL_RUNNING_MS : status === 'AWAITING_APPROVAL' ? POLL_MS : false
    },
  })
}

/** Whatever the answer was, the lists and details on the screen may be outdated now. */
function useRefreshAll() {
  const client = useQueryClient()
  return () => {
    void client.invalidateQueries({ queryKey: keys.approvals })
    void client.invalidateQueries({ queryKey: keys.runs })
  }
}

export function useDecide(id: number) {
  return useMutation({
    mutationFn: (decision: DecisionRequest) =>
      request(`/api/v1/approvals/${id}/decision`, { method: 'POST', body: decision }),
    onSettled: useRefreshAll(),
  })
}

export function useCancelRun(id: number) {
  return useMutation({
    mutationFn: () => request(`/api/v1/runs/${id}/cancel`, { method: 'POST' }),
    onSettled: useRefreshAll(),
  })
}
