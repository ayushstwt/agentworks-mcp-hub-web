# What the UI needs from the hub

Changes for [agentworks-mcp-hub](https://github.com/ayushstwt/agentworks-mcp-hub) that would make the UI better. Nothing here
blocks the current version.

## Setup screens

| Need                                                                                | Why                                                                                                                             | Until then                                                                            |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Behaviour hints, and the end of descriptions that were cut                          | A change of them resets a tool, but nobody can see what changed                                                                 | The UI says that a reset tool can look the same as before                             |
| The id of a run before it is over                                                   | `POST /api/v1/agents/{id}/runs` only answers at the end                                                                         | If the answer is lost, the UI links to the runs of the agent                          |
| A way to cancel a run that is `RUNNING`                                             | Only paused runs can be cancelled                                                                                               | "Stop waiting" stops waiting, not the run                                             |
| `GET /api/v1/tools/{id}`, a single tool by its id                                   | The dialog for classifying reads the tool when it opens and after `E035`                                                        | The UI searches by server and name, with removed tools, and takes the one with the id |
| A version check on `PUT` for servers, agents, the tools of an agent and risk levels | The last change wins without a warning. `definitionHash` protects the definition, not the level that somebody else has just set | The UI loads the current settings when a form or the dialog is opened                 |

## Approvals, runs and login

| Need                                                                                            | Why                                                                          | Until then                                                                                  |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Invisible characters escaped in run messages, answers, step arguments, step results and reasons | Only the arguments of approvals and two texts of the detail page are escaped | The UI marks them itself. Other clients are not protected                                   |
| A limit on failed logins                                                                        | The key can be guessed without any delay                                     | The example for the reverse proxy limits requests                                           |
| User accounts, or at least keys with fewer rights                                               | One key can do everything, and `decidedBy` is always `admin`                 | None                                                                                        |
| `approvalId` in the steps of later decisions                                                    | It is only in the step that requested the approval                           | A decision only links to its approval if just one is possible                               |
| A way to list deleted agents                                                                    | `GET /api/v1/agents` leaves them out, although their runs are still listed   | The filter of the run list only offers them after "Runs of this agent" on the page of a run |
| `data` marked as nullable in the OpenAPI document                                               | It is marked as never null, but every error has `data: null`                 | The UI checks the data when it arrives                                                      |
