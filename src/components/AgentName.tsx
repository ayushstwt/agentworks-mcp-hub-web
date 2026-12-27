import { useAgents } from '../api/queries'
import { UntrustedText } from './UntrustedText'

/** The hub sends only the id in most places. Deleted agents are not in its list any more. */
export function AgentName({ id }: { id: number }) {
  const { data } = useAgents()
  const agent = data?.agents.find((candidate) => candidate.id === id)
  return agent ? <UntrustedText text={agent.name} /> : <>Agent #{id}</>
}
