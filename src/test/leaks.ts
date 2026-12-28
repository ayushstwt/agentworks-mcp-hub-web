import { QueryClient } from '@tanstack/react-query'
import { vi } from 'vitest'

/**
 * Has to be called before the app is rendered. Gives the query client that the app creates, and what is in its caches.
 * The client itself keeps them in private fields, which a search through its properties does not find.
 */
export function watchQueryClient() {
  const mount = vi.spyOn(QueryClient.prototype, 'mount')
  const client = () => {
    const found = mount.mock.contexts[0]
    if (!(found instanceof QueryClient)) {
      throw new Error('The app has not created a query client')
    }
    return found
  }
  return {
    client,
    cached: () => ({
      queries: client().getQueryCache().getAll(),
      mutations: client().getMutationCache().getAll(),
    }),
  }
}

/** Paths to every string that contains the text, in everything that can be reached from an object. DOM nodes are left out. */
export function findText(root: unknown, text: string): string[] {
  const found: string[] = []
  const seen = new Set<unknown>()
  const queue: [path: string, value: unknown][] = [['', root]]
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    const [path, value] = next
    if (typeof value === 'string' && value.includes(text)) {
      found.push(path)
    }
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null || seen.has(value)) {
      continue
    }
    seen.add(value)
    if (value instanceof Node || value === window || value === globalThis) {
      continue
    }
    if (value instanceof Map) {
      value.forEach((item: unknown, key: unknown) =>
        queue.push([`${path}<key>`, key], [`${path}<value>`, item]),
      )
    }
    if (value instanceof Set) {
      value.forEach((item: unknown) => queue.push([`${path}<item>`, item]))
    }
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (descriptor && 'value' in descriptor) {
        queue.push([`${path}.${String(key)}`, descriptor.value])
      }
    }
  }
  return found
}

/** The root of React's own tree, with the props and the state of every component. */
export function reactTree(): unknown {
  const container = document.body.firstElementChild
  const key = Object.keys(container ?? {}).find((name) => name.startsWith('__reactContainer$'))
  const tree = key === undefined ? undefined : (container as unknown as Record<string, unknown>)[key]
  if (tree === undefined) {
    throw new Error('React has rendered nothing')
  }
  return tree
}

/** Every place of the page that could hold a text, also what somebody typed. */
export function pageText(): string {
  const fields = [...document.querySelectorAll<HTMLInputElement>('input, textarea, select')]
  return [
    document.documentElement.outerHTML,
    ...fields.map((field) => field.value),
    window.location.href,
    JSON.stringify(window.history.state),
    JSON.stringify({ ...sessionStorage }),
    JSON.stringify({ ...localStorage }),
    document.cookie,
    document.title,
  ].join('\n')
}
