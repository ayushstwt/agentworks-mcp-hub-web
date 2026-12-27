import { setupServer } from 'msw/node'

/** Every test adds the handlers it needs. */
export const server = setupServer()
