# What the UI needs from the hub

Changes for [agentworks-mcp-hub](https://github.com/ayushstwt/agentworks-mcp-hub) that would make the UI better. Nothing here
blocks the current version.

## High priority

**`PUT /api/v1/tools/{id}/risk` should return the tool's definition hash with the tool and require it in the request, answering 409
on a mismatch, so a classification is tied to the definition that was reviewed.**

Now a tool that changes while somebody reads it can be classified unread. Until then, the UI reads the tool again right before it
sends the request and stops if anything visible has changed. That makes the gap small but does not close it, and it cannot notice
changes that the hub does not show. `GET /api/v1/tools` and `GET /api/v1/mcp-servers/{id}/tools` would need the hash too, because
that is where the UI reads the tools.

## Setup screens

| Need                                                                   | Why                                                                                             | Until then                                                                                          |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Removed tools in the catalog, for example with a filter                | `GET /api/v1/tools` leaves out tools that their server no longer offers                         | They are only visible on agents that still have them                                                |
| Whether and when a tool was reset, stored with the tool                | `resetTools` is only in the answer to the one request that caused it. A run can reset tools too | The UI shows that answer. Later it only says that a tool is unclassified                            |
| Behaviour hints, and the end of descriptions that were cut             | A change of them resets a tool, but nobody can see what changed                                 | The UI says that a reset tool can look the same as before                                           |
| The limits of the message and of `maxSteps` in the API                 | Both can be configured, and the API document has neither                                        | The UI stops at 32,000 and 25, the highest possible values, and shows the error of the hub for less |
| The id of a run before it is over                                      | `POST /api/v1/agents/{id}/runs` only answers at the end                                         | If the answer is lost, the UI links to the runs of the agent                                        |
| A way to cancel a run that is `RUNNING`                                | Only paused runs can be cancelled                                                               | "Stop waiting" stops waiting, not the run                                                           |
| A version check on `PUT` for servers, agents and the tools of an agent | The last change wins without a warning                                                          | The UI loads the current settings when a form is opened                                             |

## Approvals, runs and login

| Need                                                                                            | Why                                                                          | Until then                                                                                  |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Invisible characters escaped in run messages, answers, step arguments, step results and reasons | Only the arguments of approvals and two texts of the detail page are escaped | The UI marks them itself. Other clients are not protected                                   |
| A limit on failed logins                                                                        | The key can be guessed without any delay                                     | The example for the reverse proxy limits requests                                           |
| User accounts, or at least keys with fewer rights                                               | One key can do everything, and `decidedBy` is always `admin`                 | None                                                                                        |
| `approvalId` in the steps of later decisions                                                    | It is only in the step that requested the approval                           | A decision only links to its approval if just one is possible                               |
| A way to list deleted agents                                                                    | `GET /api/v1/agents` leaves them out, although their runs are still listed   | The filter of the run list only offers them after "Runs of this agent" on the page of a run |
| `data` marked as nullable in the OpenAPI document                                               | It is marked as never null, but every error has `data: null`                 | The UI checks the data when it arrives                                                      |
