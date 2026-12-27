import type { Untrusted } from '../api/types'
import { UntrustedText } from './UntrustedText'

/** The hub also sends the names of deleted agents. An older one may send none. */
export function AgentName({ id, name }: { id: number; name: Untrusted | null | undefined }) {
  return name == null ? <>Agent #{id}</> : <UntrustedText text={name} />
}
