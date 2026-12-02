# History reply projection

`projectAgentHistoryEntries` copies a filtered and paginated
History page, omitting only `agent.persistence.metadata`. Provider metadata can
contain full prompts and resume state that History rows do not consume. The
optional wire field remains available to its existing persistence and agent
detail owners; canonical live agents and stored snapshots retain it unchanged.

Provider, session ID, optional native handle, null persistence and all other row
fields survive exactly. The session owner retains authorization, query matching,
sort, cursor construction and response delivery. This function owns no resources
and performs no filtering or protocol changes. Import it through `index.ts`.
Outgoing developer authorization still checks each returned agent through its
existing response owner after projection.

`projection.test.ts` covers live and archived rows, frozen source data, optional
handle fields and a 200-row page with 20,000-character provider prompts. The size
assertion measures serialized payload reduction, not device responsiveness.
