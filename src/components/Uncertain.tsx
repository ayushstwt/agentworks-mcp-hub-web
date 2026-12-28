import { isUncertain } from '../api/errors'

/** For changes that may have happened although the answer got lost. */
export function Uncertain({ error, check }: { error: unknown; check: string }) {
  return isUncertain(error) ? <p>It is not known whether the hub did it. {check}</p> : null
}
