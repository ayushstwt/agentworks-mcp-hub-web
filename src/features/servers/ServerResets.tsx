import { MAX_LOADED } from '../../api/queries'
import { useServerTools } from '../../api/tools'
import { ErrorNotice } from '../../components/ErrorNotice'
import { ResetInfo } from '../../components/ResetInfo'
import { UntrustedText } from '../../components/UntrustedText'

/** Which tools of a server lost their risk level, and why. The server itself does not say it, only its tools do. */
export function ServerResets({ id }: { id: number }) {
  const { data, error, isPending } = useServerTools(id)
  const reset = data?.items.filter((tool) => tool.resetAt != null || tool.resetReason != null) ?? []
  const withoutHash = data?.items.filter((tool) => tool.review === 'refresh-first').length ?? 0
  const most = MAX_LOADED.toLocaleString('en')
  return (
    <section aria-label="Reset tools">
      <h2>Reset tools</h2>
      {isPending && <p role="status">Loading…</p>}
      {error !== null && (
        <ErrorNotice error={error} title="The tools of the server could not be loaded">
          {data && <p>What you see below may be outdated.</p>}
        </ErrorNotice>
      )}
      {data?.complete === false && (
        <div className="notice wait">
          <strong>
            <span aria-hidden="true">⚠ </span>This list is cut
          </strong>
          <p>
            The server has more than {most} tools. Only the first {most} were checked, so reset tools can be
            missing here. The tools page has all of them.
          </p>
        </div>
      )}
      {withoutHash > 0 && (
        <p className="notice wait">
          {withoutHash} of the tools cannot be classified before the hub has read them again. Choose "Read
          tools again".
        </p>
      )}
      {data && reset.length === 0 && (
        <p>
          None of {data.complete ? 'the' : 'these'} tools is waiting for a new classification after a reset.
        </p>
      )}
      {reset.length > 0 && (
        <ul>
          {reset.map((tool) => (
            <li key={tool.id}>
              <UntrustedText text={tool.qualifiedName} />: <ResetInfo tool={tool} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
