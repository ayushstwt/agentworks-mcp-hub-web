import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrowserRouter } from 'react-router'
import { App } from '../App'
import { startSession } from '../auth/session'
import { TEST_KEY } from './fixtures'

/** The whole app at an address, as in a browser. */
export function renderApp(path: string, { loggedIn = true, user = userEvent.setup() } = {}) {
  window.history.replaceState(null, '', path)
  if (loggedIn) {
    startSession(TEST_KEY, false)
  }
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  )
  return user
}
