import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Paging } from '../components/params'
import { checked } from './client'
import { keys, list, loadAll, pathOf, write } from './queries'
import {
  rawText,
  TOOL_FIELDS,
  type RiskLevel,
  type Tool,
  type ToolRiskRequest,
  type Untrusted,
  type WireTool,
} from './types'

const PATH = '/api/v1/tools'

export interface ToolFilters {
  serverId: number | null
  name: string | null
  /** Also tools that their server no longer offers. */
  includeRemoved: boolean
}

/** What somebody reads before a classification, with the hash that says which definition it was. */
export interface ToolToReview {
  tool: Tool
  definitionHash: Untrusted | null
}

function filterOf({ serverId, name, includeRemoved }: ToolFilters): string {
  return new URLSearchParams({
    ...(serverId !== null && { serverId: String(serverId) }),
    ...(name !== null && { name }),
    ...(includeRemoved && { includeRemoved: 'true' }),
  }).toString()
}

function toReview({ definitionHash, ...tool }: WireTool): ToolToReview {
  // An older hub leaves the field out, whatever its type says.
  const hash = definitionHash as Untrusted | null | undefined
  const review = hash === undefined ? 'old-hub' : hash === null ? 'refresh-first' : 'ready'
  return { tool: { ...tool, review }, definitionHash: hash ?? null }
}

const withoutHash = (tool: WireTool): Tool => toReview(tool).tool

async function loadTools(filter: string, signal: AbortSignal) {
  const { items, complete } = await loadAll<WireTool>(PATH, filter, TOOL_FIELDS, signal)
  return { items: items.map(withoutHash), complete }
}

export function useTools(filters: ToolFilters, paging: Paging) {
  const filter = filterOf(filters)
  return useQuery({
    queryKey: keys.toolList(filter, paging),
    queryFn: async ({ signal }) => {
      const result = await list<WireTool>(pathOf(PATH, filter, paging), TOOL_FIELDS, signal)
      return { ...result, items: result.items.map(withoutHash) }
    },
    placeholderData: (previous, query) => (query?.queryKey[2] === filter ? previous : undefined),
  })
}

export function useAllTools() {
  return useQuery({
    queryKey: keys.allTools,
    queryFn: ({ signal }) => loadTools('', signal),
  })
}

/** The tools that a server offers now, as far as they can be loaded at once. */
export function useServerTools(serverId: number) {
  return useQuery({
    queryKey: keys.serverTools(serverId),
    queryFn: ({ signal }) => loadTools(filterOf({ serverId, name: null, includeRemoved: false }), signal),
  })
}

/**
 * Reads one tool for a review, outside of the cache. The hub cannot give a single tool, so this searches for it.
 *
 * @returns null if the hub does not have it any more
 */
export async function readForReview(tool: Tool, signal: AbortSignal): Promise<ToolToReview | null> {
  const filter = filterOf({ serverId: tool.serverId, name: rawText(tool.name), includeRemoved: true })
  const { items } = await loadAll<WireTool>(PATH, filter, TOOL_FIELDS, signal)
  const found = items.find(({ id }) => id === tool.id)
  return found === undefined ? null : toReview(found)
}

export function useClassify() {
  const client = useQueryClient()
  /** Only counts for the definition with this hash. If the tool has another one by now, the hub answers E035. */
  return async (id: number, riskLevel: RiskLevel, reviewedHash: Untrusted): Promise<Tool> => {
    const body: ToolRiskRequest = { riskLevel, definitionHash: rawText(reviewedHash) }
    const saved = await write(client, `${PATH}/${id}/risk`, { method: 'PUT', body })
    return withoutHash(checked<WireTool>(saved, TOOL_FIELDS))
  }
}
