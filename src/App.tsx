import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { createQueryClient } from './api/queries'
import { LoginPage } from './auth/LoginPage'
import { isLoggedIn, subscribe } from './auth/session'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Layout } from './components/Layout'
import { NotFound } from './components/NotFound'
import { ApprovalPage } from './features/approvals/ApprovalPage'
import { ApprovalsPage } from './features/approvals/ApprovalsPage'
import { RunPage } from './features/runs/RunPage'
import { RunsPage } from './features/runs/RunsPage'

export function App() {
  const [client] = useState(createQueryClient)

  // What was loaded with a key must not outlive it.
  useEffect(
    () =>
      subscribe(() => {
        if (!isLoggedIn()) {
          void client.cancelQueries()
          client.clear()
        }
      }),
    [client],
  )

  return (
    <ErrorBoundary>
      <QueryClientProvider client={client}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<Layout />}>
            <Route index element={<Navigate to="/approvals" replace />} />
            <Route path="/approvals" element={<ApprovalsPage />} />
            <Route path="/approvals/:id" element={<ApprovalPage />} />
            <Route path="/runs" element={<RunsPage />} />
            <Route path="/runs/:id" element={<RunPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
