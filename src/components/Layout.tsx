import { Navigate, NavLink, Outlet, useLocation } from 'react-router'
import { endSession, lastEndReason } from '../auth/session'
import { useIdleLogout, useLoggedIn } from '../auth/useSession'
import styles from './Layout.module.css'

/** Everything in here needs a login. */
export function Layout() {
  const loggedIn = useLoggedIn()
  const { pathname, search } = useLocation()
  useIdleLogout()

  if (!loggedIn) {
    const state = lastEndReason() === 'logout' ? null : { from: pathname + search }
    return <Navigate to="/login" replace state={state} />
  }
  return (
    <>
      <a className={styles.skip} href="#main">
        Skip to content
      </a>
      <header className={styles.header}>
        <span className={styles.brand}>MCP Hub</span>
        <nav aria-label="Main">
          <NavLink to="/approvals">Approvals</NavLink>
          <NavLink to="/runs">Runs</NavLink>
          <NavLink to="/agents">Agents</NavLink>
          <NavLink to="/tools">Tools</NavLink>
          <NavLink to="/servers">Servers</NavLink>
        </nav>
        <button type="button" onClick={() => endSession('logout')}>
          Log out
        </button>
      </header>
      <main id="main" className={styles.main} tabIndex={-1}>
        <Outlet />
      </main>
    </>
  )
}
