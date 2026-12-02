# Song recent conversation metadata

Public entry: `index.ts`. The existing canonical `fetchAgent` endpoint refreshes
only this specialist's exact saved host/workspace/agent links, using the same
newest-first visible slice as Recent chats. It never lists a host's agent
directory or infers a missing binding from titles. Load more expands that slice;
the saved 512-link capacity and ordering remain unchanged.

Names, canonical timestamps, archived/unavailable/offline states and retry
feedback are display metadata only. Local drafts, task text, IDs, current model,
canonical history and archive state are untouched. Last-known names remain
visible after a failed refresh. At most three bounded exact-ID requests run at a
time; hidden or changed targets cannot apply their responses. No polling is
created. Explicit Refresh and visible-slice changes own requests.

`useSongChatSync` owns cancellation, metadata and feedback. Ports inject the
current exact local binding, host client identity and online state. Each native
response must match both agent and workspace. Internal or unrelated agents are
unavailable. Error contents never leave the adapter. `BotsChatSyncControls` and
`BotsChatMetadataStatus` make busy, retry and stale states perceivable.
