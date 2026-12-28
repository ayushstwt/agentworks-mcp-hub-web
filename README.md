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
- **Servers.** Register MCP servers, change and delete them, and read their tools again. Shows the last check, and which tools
  were reset, when and why.
- **Tools.** The catalog of all servers, filtered by server and name, also with tools that were removed. Here
  you read what a tool says about itself and classify it, and see why the hub reset it.
- **Agents.** Create, edit, enable and disable agents, choose the tools they may use, and run them. The result appears with its
  trace. If the run needs an approval, a link leads there.

Agents can only be deleted through the [API of the hub](https://github.com/ayushstwt/agentworks-mcp-hub#api).

> **The admin key can do everything on the hub.** Read [Security](#security) before you use this for more than trying it out.

## Quickstart

You need Docker, PowerShell 7 and Node 24.15 or newer (24 or 26). The hub has to be **version 0.2.0 or
newer**: only since then does it tie a classification to the definition that was read, and older ones cannot be used to classify
tools with this UI.

1. Start the hub with its demo server. Follow the
   [quickstart of the hub](https://github.com/ayushstwt/agentworks-mcp-hub#quickstart) up to step 2. The rest is done here.

2. Start the UI in the folder of this repository:

   ```powershell
   npm install
   npm run dev
   ```

3. Open <http://127.0.0.1:5173> and log in with the `MCPHUB_ADMIN_API_KEY` from the `.env` of the hub.

4. Under "Servers", register the demo server: name `Demo tools`, slug `demo`, base URL `http://demo-mcp:8090`.

5. Under "Tools", read both tools and classify them: `add` as `SAFE`, `send_email` as `SENSITIVE`.

6. Under "Agents", create an agent with a system prompt such as "Use the add tool to calculate and the send_email tool to send
   emails." Then choose "Change tools" and give it both.

7. Run it with "Add 2 and 3, then email the result to test@example.com". It pauses, because `send_email` needs an approval.

8. Open the approval, read the arguments and approve it. "Follow the run" shows how it goes on.

If the hub is not at `http://localhost:8080`, copy `.env.example` to `.env` and change `MCPHUB_URL`.

| Problem                                                       | Cause                                                                                                                |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| "The hub cannot be reached"                                   | It is not running, or `MCPHUB_URL` is wrong. Restart `npm run dev` after changing it                                 |
| "The hub does not accept this key"                            | The key differs from the one the hub was started with. A variable in the shell wins over its `.env`                  |
| "This UI needs a newer hub"                                   | The hub has no `GET /api/v1/runs`. Update it. The inbox still works, but its order is unknown                        |
| "To classify tools, the hub has to be version 0.2.0 or newer" | The hub sends no `definitionHash` with its tools. Update it, then read the tools of each server again                |
| "Refresh the server first"                                    | The address of the server changed, or an old hub found the tool. Choose "Read tools again" on the page of the server |
| A server is refused with `E008`                               | It is internal and not in `MCPHUB_REGISTRY_ALLOWED_HOSTS` of the hub. The demo needs `demo-mcp` there                |
| You have to log in after every reload                         | That is the default. Check "Remember for this tab" to avoid it                                                       |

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

### Secrets of MCP servers

The secret of a server can be entered, but never read again. The hub only tells whether one is stored.

- It is taken out of the field as soon as you send the form, before the hub answers. After an error you have to enter it again.
- It is in one request body and nowhere else: not in the state of the page, the caches, the address, the storage or a log.
- A new base URL, endpoint path or header name has two consequences, and the UI asks before it sends such a change: **the stored
  secret is cleared, and every classified tool of the server becomes `UNCLASSIFIED` and is detached from all agents.** The tools have
  to be read again at the new address before anyone can classify them.
- With an `http://` address the secret travels unencrypted from the hub to the server. The UI warns about that.

The developer tools of a browser show request bodies to whoever sits at it, and JavaScript cannot erase a text from the memory.

### Classifying tools

`SAFE` tools run without asking anyone, so this is the most important decision here. The dialog shows the whole description and
schema that the hub has, chooses nothing for you and wants a confirmation that you have read them.

A classification only counts for the definition that you have read:

1. The dialog reads the tool from the hub when it opens. With it comes the `definitionHash`, which stands for the full description,
   the input schema and the behaviour hints.
2. When you save, the UI sends the hash of exactly what the dialog shows, never that of a later version.
3. If the tool has another definition by then, the hub answers 409 (`E035`) and changes nothing. The dialog stays open, loads the tool
   again, clears your choice and your confirmation, and shows the new definition. **Nothing is sent until you have reviewed it and
   save again.** If you wanted to set the tool to `UNCLASSIFIED` and the hub has already done that, the dialog says so.

Good to know:

- **A tool without a hash cannot be classified.** That happens after the address of its server changed, or if an old version of the hub
  found it. "Read tools again" on the page of the server fixes it.
- **The UI does not notice** a changed title (not part of the hash, and models never see it), a new slug of the server, or that
  another admin changed the risk level while the dialog was open. For the level, the last change wins.
- The hash proves that the definition is the one that was read, not that all of it was visible. The hub does not show behaviour hints
  or the end of long descriptions, so a reset tool can look the same as before.
- The hash is not secret, but nobody needs to see it. It is only in the state of the open dialog and in the request, not in the page,
  the address, the caches, the storage or a log.

### Reset and removed tools

The hub sets a classified tool back to `UNCLASSIFIED` and takes it away from all agents when it is not the tool any more that somebody
reviewed. The tools page, the dialog and the page of the server show when and why:

| Reason of the hub                 | Meaning                                                          |
| --------------------------------- | ---------------------------------------------------------------- |
| `DEFINITION_CHANGED`              | The definition had changed when the server was refreshed         |
| `DEFINITION_CHANGED_AT_RUN_START` | The definition had changed when a run started                    |
| `DESTINATION_CHANGED`             | The base URL, endpoint path or header name of the server changed |

"Never reset, or classified since" is shown if there is nothing to report. Resets by a hub older than 0.2.0 look the same, because it did
not record them. The page of a server checks its first 1,000 tools and says so if there are more.

"Include removed tools" also lists tools that their server no longer offers. They cannot be classified. The hub keeps their old risk
level, **which applies again if the tool comes back unchanged**.

### Runs and the idle timeout

The length of the message, the steps of an agent and the days of the run filter are checked against what the hub accepts, from
`GET /api/v1/limits`. If that request fails, the UI allows the highest values that any hub can have (32,000 characters, 25 steps, 366
days), and the hub refuses what is too much for it.

Starting a run waits for its result. "Stop waiting", leaving the page and the idle timeout do not stop the run: it goes on in the
hub and can still use tools. After logging in again, you find it in the list of runs. The hub cannot stop a run while it is working.
Disabling the agent makes it fail at its next tool call.

Nothing that changes something is ever repeated on its own. If an answer gets lost, the UI says that the result is not known.

### Remaining risks

- **A malicious browser extension or a compromised dependency can read the key**, because it runs in the same page.
- **There is one admin.** The hub cannot tell who decided something, and everybody with the key can do everything.
- **The hub does not slow down failed logins.** Limit requests in the reverse proxy and restrict who can reach it.
- A browser may offer to save the key, or the secret of a server, as a password. Decline that.
- **The last change wins.** If two people edit the same server or agent at the same time, the hub does not notice.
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

`src/api/limits.ts` repeats the fixed limits of the document for the forms, so that the document does not become part of the build. It
also has the fallbacks for the configurable limits. A test compares both with the document.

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
src/features/servers/     Server list, page and form
src/features/tools/       Tool catalog and classification
src/features/agents/      Agents, their tools and the run panel
src/test/                 Simulated hub and test data
```

## Roadmap

| Phase | Content                                                                               | Status  |
| ----- | ------------------------------------------------------------------------------------- | ------- |
| 7a    | Login, approval inbox, run viewer                                                     | done    |
| 7b    | Servers, tools, agents, starting runs                                                 | done    |
| 7b.1  | Classification tied to the definition that was read, reset reasons, limits of the hub | done    |
| Next  | Analytics dashboard                                                                   | planned |
| Next  | Docker image for production                                                           | planned |

[docs/backend-needs.md](docs/backend-needs.md) lists what the UI needs from the hub.

## License

[Apache License 2.0](LICENSE)
