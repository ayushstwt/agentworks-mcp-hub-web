// Saves the hub's OpenAPI document. The hub only serves it with MCPHUB_DOCS_PUBLIC=true.
import { writeFile } from 'node:fs/promises'

const url = new URL('/v3/api-docs', process.env.MCPHUB_URL || 'http://localhost:8080')

/** Sorted, so that a difference in the file is a difference in the API. */
function sorted(value) {
  if (Array.isArray(value)) {
    return value.map(sorted)
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sorted(value[key])]),
    )
  }
  return value
}

const response = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null)
if (!response?.ok) {
  console.error(`No OpenAPI document at ${url.href}. Is the hub running with MCPHUB_DOCS_PUBLIC=true?`)
  process.exit(1)
}
const spec = await response.json()
// The address of the hub it was read from says nothing about the API.
delete spec.servers
await writeFile(new URL('../openapi/hub.json', import.meta.url), JSON.stringify(sorted(spec), null, 2) + '\n')
console.log('Saved openapi/hub.json')
