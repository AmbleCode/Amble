# Chat artifacts

The host that runs a chat keeps the list of what that chat made or was given. The app's
Artifacts sheet and the `list_chat_artifacts` tool read this record, not the part of the
conversation a device or a provider still holds.

## Why it exists

The app used to rebuild the list from the timeline rows it had loaded: the newest page
plus whatever had been scrolled to. A reload, reconnect, restart or provider switch
therefore changed the list.

## What is recorded

Read from the host's stored timeline, subagents included:

- completed file writes, and files a provider creates through a patch (`--- /dev/null`);
- documents and media linked in a reply;
- files and images a person sent into the chat.

A file is recorded only if it can be found when it is read. External links are not
artifacts. Editing a file never lists it; editing a listed file refreshes its copy.

The record is filled as turns end and when the list is asked for. Existing chats are
filled the first time they are asked for, from whatever history the host still has;
anything that is no longer there, or whose file is gone, is not recovered.

## Where it lives

- Records: `chat_artifacts*` tables in the daemon database (an additive schema module).
- Copies: `$PASEO_HOME/chat-artifacts/<sha256>`, private files. They are not database
  blobs because corrupt-database salvage reads each table into memory.
- Readable names for a copy whose original is gone:
  `$PASEO_HOME/uploads/chat-artifacts/`, opened through the existing upload route.

While the original exists it is what opens, including later changes. Once it is gone the
copy opens, as of the last time the chat wrote or linked it.

A file is listed without a copy when it is larger than 20 MiB, when the chat's copies
would pass 500 MiB, when it is outside the chat's workspace, the temporary directory and
the upload store, when it is part of the host's own state (chats without a project and
worktrees live in the host's folder and are copied like any other workspace), or when it looks like a credential (`.env`, keys). A chat holds at most
2000 entries.

## When entries go away

| Event                                                          | Effect                                                                                                                                                                 |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compaction, provider, account or model switch, reload, restart | None                                                                                                                                                                   |
| Rewind                                                         | None: what was made stays listed                                                                                                                                       |
| Fork to a new chat                                             | The new chat starts its own list                                                                                                                                       |
| Person deletes an entry                                        | Entry and copy removed; it returns only if made again                                                                                                                  |
| Chat tab closed on every device                                | Its readable copy URLs are withdrawn at once; reopening publishes them again. Content-addressed copies stay according to the rules below                               |
| Chat deleted                                                   | Everything removed at once; a copy shared with another live chat stays until that chat's link also ends                                                                |
| Chat archived                                                  | Removed after `daemon.chatArtifactRetentionDays` (default 5, 0 = never)                                                                                                |
| Chat unarchived before then                                    | Nothing removed                                                                                                                                                        |
| Host restart                                                   | Reconciles on start: missing/internal chats are purged, due archives expired, closed tabs' readable copies withdrawn, and unreferenced readable names and blobs pruned |

`AgentManager.subscribeAgentLifecycle` is the single owner of chat close, archive,
unarchive and delete events; archived chats get an event-driven expiry timer (no new
polling), and the hourly sweep remains as a fallback for retention setting changes.
A deleted, missing or foreign-host chat resolves as empty without disturbing local rows.
A missing original or copy is listed as `missing` (the `list_chat_artifacts` tool reports
it as `removed`) instead of failing, and a person-removed entry is reported under
`removed` by the tool. Deleting an artifact never breaks the chat or a later turn.

The default follows the existing rule for archived chats' attachment copies
(`server/agent/attachment-retention.ts`). Only the host's records and copies are ever
removed, never a file in a project or an original upload. Files and images a person sent
are entries too, so a longer setting keeps the artifact copy of them after the sent
attachment copy has gone.

## Access

`agent.artifacts.list` needs `workspace.read`; `agent.artifacts.delete` needs
`workspace.write`. The agent tool reads only the calling chat. Hosts advertise
`server_info.features.chatArtifacts`; without it the app keeps deriving the list from the
loaded conversation.

## Checks

`service.test.ts`, `lifecycle.test.ts`, `deletion.test.ts`, `tool-results.test.ts`.
