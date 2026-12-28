import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { createQueryClient } from './api/queries'
import { LoginPage } from './auth/LoginPage'
import { isLoggedIn, subscribe } from './auth/session'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Layout } from './components/Layout'
import { NotFound } from './components/NotFound'
import { AgentFormPage } from './features/agents/AgentFormPage'
import { AgentPage } from './features/agents/AgentPage'
import { AgentsPage } from './features/agents/AgentsPage'
import { ApprovalPage } from './features/approvals/ApprovalPage'
import { ApprovalsPage } from './features/approvals/ApprovalsPage'
import { RunPage } from './features/runs/RunPage'
import { RunsPage } from './features/runs/RunsPage'
import { ServerFormPage } from './features/servers/ServerFormPage'
import { ServerPage } from './features/servers/ServerPage'
import { ServersPage } from './features/servers/ServersPage'
import { ToolsPage } from './features/tools/ToolsPage'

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
            <Route path="/agents" element={<AgentsPage />} />
            <Route path="/agents/new" element={<AgentFormPage />} />
            <Route path="/agents/:id" element={<AgentPage />} />
            <Route path="/agents/:id/edit" element={<AgentFormPage />} />
            <Route path="/tools" element={<ToolsPage />} />
            <Route path="/servers" element={<ServersPage />} />
            <Route path="/servers/new" element={<ServerFormPage />} />
            <Route path="/servers/:id" element={<ServerPage />} />
            <Route path="/servers/:id/edit" element={<ServerFormPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
