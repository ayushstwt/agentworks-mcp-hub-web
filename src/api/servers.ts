import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Paging } from '../components/params'
import { checked, request } from './client'
import { keys, list, loadAll, pathOf, write } from './queries'
import { SERVER_FIELDS, type CreateServerRequest, type McpServer, type UpdateServerRequest } from './types'

const PATH = '/api/v1/mcp-servers'
/** The hub connects to the server meanwhile, by default for up to 30 seconds. */
const CONNECT_TIMEOUT_MS = 2 * 60_000

export function useServers(paging: Paging) {
  return useQuery({
    queryKey: keys.serverList(paging),
    queryFn: ({ signal }) => list<McpServer>(pathOf(PATH, '', paging), SERVER_FIELDS, signal),
    placeholderData: (previous) => previous,
  })
}

/** All servers to choose from, and for their names. */
export function useAllServers() {
  return useQuery({
    queryKey: keys.allServers,
    queryFn: ({ signal }) => loadAll<McpServer>(PATH, '', SERVER_FIELDS, signal),
  })
}

export function useServer(id: number) {
  return useQuery({
    queryKey: keys.server(id),
    queryFn: async ({ signal }) =>
      checked<McpServer>((await request(`${PATH}/${id}`, { signal })).data, SERVER_FIELDS),
  })
}

export function useServerWrites() {
  const client = useQueryClient()
  return {
    register: async (body: CreateServerRequest) =>
      checked<McpServer>(
        await write(client, PATH, { method: 'POST', body, timeoutMs: CONNECT_TIMEOUT_MS }),
        SERVER_FIELDS,
      ),
    update: async (id: number, body: UpdateServerRequest) =>
      checked<McpServer>(await write(client, `${PATH}/${id}`, { method: 'PUT', body }), SERVER_FIELDS),
    refresh: async (id: number) =>
      checked<McpServer>(
        await write(client, `${PATH}/${id}/refresh`, { method: 'POST', timeoutMs: CONNECT_TIMEOUT_MS }),
        SERVER_FIELDS,
      ),
    remove: async (id: number) => {
      // Its page is still open and would ask for a server that does not exist any more.
      await write(client, `${PATH}/${id}`, { method: 'DELETE' }, keys.server(id))
    },
  }
}
