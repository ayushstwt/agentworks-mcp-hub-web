import { Component, type ReactNode } from 'react'

/** Shows no details on purpose. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    return this.state.failed ? (
      <main role="alert">
        <h1>Something went wrong</h1>
        <p>Reload the page to continue. You may have to log in again.</p>
      </main>
    ) : (
      this.props.children
    )
  }
}
