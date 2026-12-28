import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Paging } from '../components/params'
import { checked } from './client'
import { keys, list, loadAll, pathOf, write } from './queries'
import { rawText, TOOL_FIELDS, type RiskLevel, type Tool } from './types'

const PATH = '/api/v1/tools'

export interface ToolFilters {
  serverId: number | null
  name: string | null
}

function filterOf({ serverId, name }: ToolFilters): string {
  return new URLSearchParams({
    ...(serverId !== null && { serverId: String(serverId) }),
    ...(name !== null && { name }),
  }).toString()
}

export function useTools(filters: ToolFilters, paging: Paging) {
  const filter = filterOf(filters)
  return useQuery({
    queryKey: keys.toolList(filter, paging),
    queryFn: ({ signal }) => list<Tool>(pathOf(PATH, filter, paging), TOOL_FIELDS, signal),
    placeholderData: (previous, query) => (query?.queryKey[2] === filter ? previous : undefined),
  })
}

export function useAllTools() {
  return useQuery({
    queryKey: keys.allTools,
    queryFn: ({ signal }) => loadAll<Tool>(PATH, '', TOOL_FIELDS, signal),
  })
}

/** The tool is not what the person has read any more, so nothing was sent. */
export class ToolChangedError extends Error {
  constructor() {
    super('The tool changed')
    this.name = 'ToolChangedError'
  }
}

export function useClassify() {
  const client = useQueryClient()
  /**
   * The hub does not ask which definition was reviewed, so a tool that changed in the meantime would be classified
   * unread. Reading it again right before leaves only a moment for that.
   */
  return async (reviewed: Tool, riskLevel: RiskLevel): Promise<Tool> => {
    const filter = filterOf({ serverId: reviewed.serverId, name: rawText(reviewed.name) })
    const { items } = await loadAll<Tool>(PATH, filter, TOOL_FIELDS)
    const current = items.find((tool) => tool.id === reviewed.id)
    if (current === undefined || visiblePartOf(current) !== visiblePartOf(reviewed)) {
      void client.invalidateQueries()
      throw new ToolChangedError()
    }
    const path = `${PATH}/${reviewed.id}/risk` as const
    return checked<Tool>(await write(client, path, { method: 'PUT', body: { riskLevel } }), TOOL_FIELDS)
  }
}

/** With the risk level: if the hub reset it, the definition changed, even if that is not visible. */
function visiblePartOf(tool: Tool): string {
  return JSON.stringify([
    tool.serverId,
    tool.qualifiedName,
    tool.title,
    tool.description,
    tool.descriptionTruncated,
    tool.inputSchema,
    tool.riskLevel,
  ])
}
