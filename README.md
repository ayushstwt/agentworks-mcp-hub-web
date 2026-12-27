# AgentWorks MCP Hub Web

The web interface for [AgentWorks MCP Hub](https://github.com/ayushstwt/agentworks-mcp-hub), a self-hosted control plane for AI
agents that use MCP tools.

[![CI](https://github.com/ayushstwt/agentworks-mcp-hub-web/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ayushstwt/agentworks-mcp-hub-web/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue)](LICENSE)

When an agent wants to use a sensitive tool, the hub pauses the run until a person decides. Here you do that:

- **Approval inbox.** What is waiting, most urgent first, with the time left, and what was decided before.
- **Approval detail.** The exact arguments of the call, with warnings about hidden parts and untrusted texts, to approve or
  deny.
- **Run viewer.** All runs, filtered by status, agent and day, and the full trace of each run, with its approvals. Paused runs
  can be cancelled.

Servers, tools and agents are still managed through the [API of the hub](https://github.com/ayushstwt/agentworks-mcp-hub#api).

> **The admin key can do everything on the hub.** Read [Security](#security) before you use this for more than trying it out.

## Quickstart

You need Docker, PowerShell 7 and Node 24.15 or newer (24 or 26). The hub has to be new enough to have `GET /api/v1/runs`.

1. Start the hub with its demo server. Follow the
   [quickstart of the hub](https://github.com/ayushstwt/agentworks-mcp-hub#quickstart) up to step 6. You then have a run that waits
   for an approval.

2. Start the UI in the folder of this repository:

   ```powershell
   npm install
   npm run dev
   ```

3. Open <http://127.0.0.1:5173> and log in with the `MCPHUB_ADMIN_API_KEY` from the `.env` of the hub.

4. Open the approval, read the arguments and approve it. "Follow the run" shows how it goes on.

If the hub is not at `http://localhost:8080`, copy `.env.example` to `.env` and change `MCPHUB_URL`.

| Problem                               | Cause                                                                                               |
| ------------------------------------- | --------------------------------------------------------------------------------------------------- |
| "The hub cannot be reached"           | It is not running, or `MCPHUB_URL` is wrong. Restart `npm run dev` after changing it                |
| "The hub does not accept this key"    | The key differs from the one the hub was started with. A variable in the shell wins over its `.env` |
| "This UI needs a newer hub"           | The hub has no `GET /api/v1/runs`. Update it. The inbox still works, but its order is unknown       |
| You have to log in after every reload | That is the default. Check "Remember for this tab" to avoid it                                      |

## Security

### An exception from the advice of the hub

The admin key can do everything. So the hub advises not to store it in a web page, an app or anything else that others can read,
and not to enter it on a machine or in a network you do not trust. **This UI is a deliberate exception**, because there is no
weaker login yet:

- It keeps the key in memory only, unless you check "Remember for this tab". Then the key is also in the `sessionStorage` of
  that tab, and may be kept by the session-restore features of the browser.
- It is made to run on the same origin as the API, behind a reverse proxy with HTTPS, which has to send the strict
  Content-Security-Policy.

Everything else in the advice still applies: only use it on a computer and in a network you trust.

### What protects the key

- **Only in memory by default.** The key is in one variable and gone after a reload. "Remember for this tab" also puts it into
  `sessionStorage`, which other tabs cannot read. It is never written to `localStorage`, cookies, addresses or the history.
- **Idle timeout.** After 15 minutes without mouse, keyboard or touch input, the key and all loaded data are forgotten and
  running requests are stopped. Automatic refreshing does not count as activity. The same happens at once when the hub refuses
  the key, or when you log out.
- **Same origin.** The browser only talks to the server that the UI came from, which forwards `/api/` to the hub. So the hub
  needs no CORS, and the key goes nowhere else.
- **Strict Content-Security-Policy.** Only scripts of this app run. No inline scripts, no `eval`, no other hosts. There are no
  third-party scripts, fonts or analytics.

### Untrusted text

Tool descriptions, arguments, messages and results come from MCP servers and models, and can be written to mislead you. They all
go through one component that shows plain text, never HTML or links. Characters that are invisible or change the direction of
text appear as a mark such as `U+202E`. The compiler rejects code that shows a text of the hub in any other way.

Letters that look alike, such as a Latin and a Cyrillic "a", are **not** marked. Texts in Hebrew or Arabic can still change the
visible order of the characters around them.

### Remaining risks

- **A malicious browser extension or a compromised dependency can read the key**, because it runs in the same page.
- **There is one admin.** The hub cannot tell who decided something, and everybody with the key can do everything.
- **The hub does not slow down failed logins.** Limit requests in the reverse proxy and restrict who can reach it.
- A browser may offer to save the key as a password. Decline that.
- With "Remember for this tab", the key may be kept by the session-restore features of the browser.

Report vulnerabilities as described in [SECURITY.md](SECURITY.md).

## Production

The build is a folder of static files. [docs/reverse-proxy.md](docs/reverse-proxy.md) describes how to serve it, with the headers
and an example for nginx. A Docker image is on the [roadmap](#roadmap).

## Configuration

Set these as environment variables or in `.env`.

| Variable                    | Default                 | Purpose                                                                                                                                              |
| --------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MCPHUB_URL`                | `http://localhost:8080` | Where `npm run dev` and `npm run preview` forward `/api/` to. Also used by `types:fetch`, but only as an environment variable. Not part of the build |
| `VITE_IDLE_TIMEOUT_MINUTES` | `15`                    | Minutes until the idle timeout, a whole number from 1 to 120. Fixed at build time. The build fails if it is invalid                                  |

Everything that starts with `VITE_` can be read by anyone who can open the UI. Never put a secret into such a variable.

## Development

| Command             | Purpose                                                                                |
| ------------------- | -------------------------------------------------------------------------------------- |
| `npm run dev`       | Development server on <http://127.0.0.1:5173>                                          |
| `npm run check`     | Everything that CI checks: the next four commands                                      |
| `npm run lint`      | ESLint and Prettier. `npm run format` fixes the format                                 |
| `npm run typecheck` | TypeScript, and whether the generated types fit the saved API document                 |
| `npm run test`      | Tests with a simulated hub. `npm run test:watch` repeats them on changes               |
| `npm run build`     | Production build in `dist/`                                                            |
| `npm run preview`   | Serves `dist/` with the production headers on <http://127.0.0.1:4173>                  |
| `npm audit`         | Known vulnerabilities in the dependencies. Not part of CI, so run it from time to time |

Install scripts of dependencies are switched off in `.npmrc`. TypeScript stays at version 6 for now, because the linter and the
type generator do not support version 7 yet.

### Types of the API

The types of all responses are generated from the OpenAPI document of the hub. Both files are committed:
`openapi/hub.json` shows what changed in the API, and `src/api/schema.gen.ts` makes the project build without a hub.

After a change of the API, start the hub with `MCPHUB_DOCS_PUBLIC=true` and run:

```powershell
$env:MCPHUB_URL = 'http://localhost:8080'
npm run types:fetch
```

`npm run types:generate` only repeats the second half, without a hub. CI checks that both files fit together, but it cannot
notice that the hub has changed.

### Layout

```
openapi/hub.json          API document of the hub
config/                   Security headers of the dev and preview server
docs/                     Reverse proxy, wishes for the backend
scripts/                  Download of the API document
src/api/                  Client, errors, queries and generated types
src/auth/                 Login, session and idle timeout. Only session.ts knows the key
src/components/           Shared parts, such as UntrustedText
src/features/approvals/   Inbox, detail and decision
src/features/runs/        Run list and trace
src/test/                 Simulated hub and test data
```

## Roadmap

| Phase | Content                                        | Status  |
| ----- | ---------------------------------------------- | ------- |
| 7a    | Login, approval inbox, run viewer              | done    |
| Next  | Servers and tools: register, refresh, classify | planned |
| Next  | Agents: create, edit, choose tools, start runs | planned |
| Next  | Analytics dashboard                            | planned |
| Next  | Docker image for production                    | planned |

[docs/backend-needs.md](docs/backend-needs.md) lists what the UI needs from the hub.

## License

[Apache License 2.0](LICENSE)
