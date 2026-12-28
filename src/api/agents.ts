import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Paging } from '../components/params'
import { checked, checkedList, request } from './client'
import { keys, list, loadedRun, pathOf, write, type LoadedRun } from './queries'
import {
  AGENT_DETAIL_FIELDS,
  AGENT_TOOL_FIELDS,
  rawText,
  type Agent,
  type AgentRequest,
  type AgentTool,
} from './types'

const PATH = '/api/v1/agents'
/** Longer than a run can take in any configuration of the hub, which is 10 minutes. */
const RUN_TIMEOUT_MS = 11 * 60_000

function checkedAgent(data: unknown): Agent {
  const agent = checked<Agent>(data, AGENT_DETAIL_FIELDS)
  return { ...agent, tools: checkedList<AgentTool>(agent.tools, AGENT_TOOL_FIELDS) }
}

export function useAgentList(paging: Paging) {
  return useQuery({
    queryKey: keys.agentList(paging),
    queryFn: ({ signal }) => list<Agent>(pathOf(PATH, '', paging), AGENT_DETAIL_FIELDS, signal),
    placeholderData: (previous) => previous,
  })
}

export function useAgent(id: number) {
  return useQuery({
    queryKey: keys.agent(id),
    queryFn: async ({ signal }) => checkedAgent((await request(`${PATH}/${id}`, { signal })).data),
  })
}

export function useAgentWrites() {
  const client = useQueryClient()
  const update = async (id: number, body: AgentRequest) =>
    checkedAgent(await write(client, `${PATH}/${id}`, { method: 'PUT', body }))
  return {
    create: async (body: AgentRequest) => checkedAgent(await write(client, PATH, { method: 'POST', body })),
    update,
    /** The hub only takes all settings together, so they are read first, to bring back nothing that is outdated. */
    setEnabled: async (id: number, enabled: boolean) => {
      const agent = checkedAgent((await request(`${PATH}/${id}`)).data)
      return update(id, { ...settingsOf(agent), enabled })
    },
    replaceTools: async (id: number, toolIds: number[]) =>
      checkedAgent(await write(client, `${PATH}/${id}/tools`, { method: 'PUT', body: { toolIds } })),
    /** Ends when the run is over or paused. Stopping the request does not stop the run. */
    run: async (id: number, message: string, signal: AbortSignal): Promise<LoadedRun> =>
      loadedRun(
        await write(client, `${PATH}/${id}/runs`, {
          method: 'POST',
          body: { message },
          signal,
          timeoutMs: RUN_TIMEOUT_MS,
        }),
      ),
  }
}

/** Without `enabled`, which the hub then leaves as it is. */
function settingsOf(agent: Agent): AgentRequest {
  return {
    name: rawText(agent.name),
    slug: rawText(agent.slug),
    systemPrompt: rawText(agent.systemPrompt),
    ...(agent.description != null && { description: rawText(agent.description) }),
    ...(agent.model != null && { model: rawText(agent.model) }),
    ...(agent.maxSteps != null && { maxSteps: agent.maxSteps }),
  }
}
