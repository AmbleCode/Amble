# Bot reset

Follows OpenBot's Reset (CopilotKit/OpenBot, MIT, revision `1b112a31ca06`: `resetBot` in
`api/openapi/bots.yaml` and its Manage section): count first, then remove what the Bot holds for
the person, and keep the Bot. Amble has one owner per computer, and moves data aside instead of
deleting it.

Only the Owner may run it (`bot.bots.request` actions `reset_plan` and `reset`).

| Taken                                                    | What happens                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| The Bot's conversations on this computer                 | Archived; link removed from the Bots document; past-chat search leaves them out |
| The Bot's notes and their history                        | Moved to the reset folder                                                       |
| Routines and follow-up schedules of those conversations  | Recorded, then deleted                                                          |
| Unfinished goals                                         | Finished; the records stay                                                      |
| "Allow for this conversation" and "Always allow" answers | Recorded, then revoked                                                          |
| Copied app memory                                        | Source choice recorded, then removed with its copy                              |

The reset folder is `<home>/bot/reset-archive/<time>-<bot hash>-<id>/`, with `reset.json` and
`notes/`. Everything else is kept: the Bot, its instructions, model, access grants, knowledge,
learned skills, computer, sign-ins, the owner's shared memory and every other Bot. If a step fails
the document keeps its conversation links, so the reset can be run again.
