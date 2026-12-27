# What the UI needs from the hub

Changes for [agentworks-mcp-hub](https://github.com/ayushstwt/agentworks-mcp-hub) that would make the UI better. Nothing here
blocks the current version.

| Need                                                                                            | Why                                                                          | Until then                                                                                  |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Invisible characters escaped in run messages, answers, step arguments, step results and reasons | Only the arguments of approvals and two texts of the detail page are escaped | The UI marks them itself. Other clients are not protected                                   |
| A limit on failed logins                                                                        | The key can be guessed without any delay                                     | The example for the reverse proxy limits requests                                           |
| User accounts, or at least keys with fewer rights                                               | One key can do everything, and `decidedBy` is always `admin`                 | None                                                                                        |
| `approvalId` in the steps of later decisions                                                    | It is only in the step that requested the approval                           | A decision only links to its approval if just one is possible                               |
| A way to list deleted agents                                                                    | `GET /api/v1/agents` leaves them out, although their runs are still listed   | The filter of the run list only offers them after "Runs of this agent" on the page of a run |
| `data` marked as nullable in the OpenAPI document                                               | It is marked as never null, but every error has `data: null`                 | The UI checks the data when it arrives                                                      |
