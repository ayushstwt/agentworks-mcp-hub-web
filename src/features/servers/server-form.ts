import { matches, SERVER_LIMITS } from '../../api/limits'
import { rawText, type McpServer } from '../../api/types'
import { checkSlug, checkText, type Problems } from '../../components/form/problems'

/** Everything but the secret. */
export interface ServerValues {
  name: string
  slug: string
  baseUrl: string
  endpointPath: string
  authHeaderName: string
}

export const EMPTY: ServerValues = {
  name: '',
  slug: '',
  baseUrl: '',
  endpointPath: '/mcp',
  authHeaderName: '',
}

export function valuesOf(server: McpServer): ServerValues {
  return {
    name: rawText(server.name),
    slug: rawText(server.slug),
    baseUrl: rawText(server.baseUrl),
    endpointPath: rawText(server.endpointPath),
    authHeaderName: rawText(server.authHeaderName),
  }
}

export function trimmed(values: ServerValues): ServerValues {
  return {
    name: values.name.trim(),
    slug: values.slug.trim(),
    baseUrl: values.baseUrl.trim(),
    endpointPath: values.endpointPath.trim(),
    authHeaderName: values.authHeaderName.trim(),
  }
}

/** Only what the API document says, and what is needed for that. The hub checks more. */
export function check(values: ServerValues, secret: string, isNew: boolean): Problems {
  const { min, max, pattern } = SERVER_LIMITS.authSecret
  const hasHeader = values.authHeaderName !== ''
  return {
    name: checkText(values.name, SERVER_LIMITS.name, { required: true }),
    slug: checkSlug(values.slug, SERVER_LIMITS.slug),
    baseUrl:
      checkText(values.baseUrl, SERVER_LIMITS.baseUrl, { required: true }) ??
      (/^https?:\/\/[^\s/?#@\\]+\/?$/i.test(values.baseUrl)
        ? null
        : 'Use http:// or https://, the host and an optional port, with nothing after it.'),
    endpointPath:
      checkText(values.endpointPath, SERVER_LIMITS.endpointPath) ??
      (values.endpointPath === '' || values.endpointPath.startsWith('/') ? null : 'Start with a slash.'),
    authHeaderName:
      checkText(values.authHeaderName, SERVER_LIMITS.authHeaderName) ??
      (secret !== '' && !hasHeader ? 'A secret needs the name of its header.' : null),
    authSecret:
      secret === ''
        ? isNew && hasHeader
          ? 'Enter the value of the header.'
          : null
        : secret.length < min || secret.length > max
          ? `Use ${min} to ${max.toLocaleString('en')} characters.`
          : matches(pattern, secret)
            ? null
            : 'Use only printable ASCII characters, without spaces at the start or end.',
  }
}

/**
 * Whether the hub will see another destination. It then drops the stored secret and resets the tools. The hub writes
 * addresses in lowercase and without a slash at the end. In doubt this says yes, which only leads to a warning.
 */
export function movesElsewhere(before: ServerValues, after: ServerValues): boolean {
  const destination = ({ baseUrl, endpointPath, authHeaderName }: ServerValues) =>
    JSON.stringify([baseUrl.toLowerCase().replace(/\/$/, ''), endpointPath || '/mcp', authHeaderName])
  return destination(before) !== destination(trimmed(after))
}
