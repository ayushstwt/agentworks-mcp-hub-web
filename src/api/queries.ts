import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { checked, checkedList, request, type Page } from './client'
import { ApiError } from './errors'
import {
  AGENT_FIELDS,
  APPROVAL_FIELDS,
  RUN_FIELDS,
  type Agent,
  type Approval,
  type ApprovalStatus,
  type DecisionRequest,
  type Run,
} from './types'

export const POLL_MS = 10_000
export const POLL_RUNNING_MS = 3_000

const PAGE_SIZE = 20
const AGENTS_PAGE_SIZE = 100
const MAX_AGENT_PAGES = 10

export interface Listed<T> {
  items: T[]
  page: Page
  clockOffsetMs: number
}

/** Query keys only hold ids, filters and page numbers. The admin key must never be part of one. */
const keys = {
  approvals: ['approvals'] as const,
  approvalList: (status: ApprovalStatus | null, page: number) => ['approvals', 'list', status, page] as const,
  approval: (id: number) => ['approvals', 'detail', id] as const,
  runs: ['runs'] as const,
  runList: (agentId: number, page: number) => ['runs', 'list', agentId, page] as const,
  run: (id: number) => ['runs', 'detail', id] as const,
  agents: ['agents'] as const,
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

async function list<T>(
  path: Parameters<typeof request>[0],
  fields: readonly string[],
  signal: AbortSignal,
): Promise<Listed<T>> {
  const { data, page, clockOffsetMs } = await request(path, { signal })
  const items = checkedList<T>(data, fields)
  return { items, page: page ?? { number: 0, totalPages: 1, totalItems: items.length }, clockOffsetMs }
}

export function useApprovals(status: ApprovalStatus | null, page: number) {
  return useQuery({
    queryKey: keys.approvalList(status, page),
    queryFn: ({ signal }) =>
      list<Approval>(
        `/api/v1/approvals?${status === null ? '' : `status=${status}&`}page=${page}&size=${PAGE_SIZE}`,
        APPROVAL_FIELDS,
        signal,
      ),
    // Pauses while the tab is hidden, which is the default of refetchInterval.
    refetchInterval: POLL_MS,
    // Keeps the old page visible while the next one loads, but never the rows of another filter.
    placeholderData: (previous, query) => (query?.queryKey[2] === status ? previous : undefined),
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

/** All agents, because their names are needed wherever the hub only sends an id. */
export function useAgents() {
  return useQuery({
    queryKey: keys.agents,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const agents: Agent[] = []
      let totalPages = 1
      for (let page = 0; page < totalPages && page < MAX_AGENT_PAGES; page++) {
        const result = await list<Agent>(
          `/api/v1/agents?page=${page}&size=${AGENTS_PAGE_SIZE}`,
          AGENT_FIELDS,
          signal,
        )
        agents.push(...result.items)
        totalPages = result.page.totalPages
      }
      return { agents, complete: totalPages <= MAX_AGENT_PAGES }
    },
  })
}

export function useRuns(agentId: number | null, page: number) {
  return useQuery({
    queryKey: keys.runList(agentId ?? 0, page),
    enabled: agentId !== null,
    queryFn: ({ signal }) =>
      list<Run>(`/api/v1/agents/${agentId ?? 0}/runs?page=${page}&size=${PAGE_SIZE}`, RUN_FIELDS, signal),
    refetchInterval: POLL_MS,
    placeholderData: (previous, query) => (query?.queryKey[2] === agentId ? previous : undefined),
  })
}

export function useRun(id: number) {
  return useQuery({
    queryKey: keys.run(id),
    queryFn: async ({ signal }) => {
      const { data, clockOffsetMs } = await request(`/api/v1/runs/${id}`, { signal })
      const run = checked<Run>(data, RUN_FIELDS)
      return {
        run: { ...run, approvals: checkedList<Approval>(run.approvals ?? [], APPROVAL_FIELDS) },
        clockOffsetMs,
      }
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
