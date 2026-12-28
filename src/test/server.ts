import { http } from 'msw'
import { setupServer } from 'msw/node'
import { limits, ok } from './fixtures'

/** Every test adds the handlers it needs. Only the limits are always there, because several pages ask for them. */
export const server = setupServer(http.get('/api/v1/limits', () => ok(limits())))
