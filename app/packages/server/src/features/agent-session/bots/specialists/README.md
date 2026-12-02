# Shared Song specialist definitions

The account-default follow-up exposes a separate optional account RPC through
`BotsAccountSpecialistsService`. Bootstrap injects the bound host account, live
account-enrolled Owner check and fixed per-account persistence. The expected user
ID in a request never establishes identity. Manual Owner pairings, Developers,
Viewers and other accounts cannot retrieve or mutate this account catalog.
Its records never enter the older explicit-sharing responses. See the
[account-default record](../../../../../../docs/implementation/song-account-default-20261023.md).

Public entry: `index.ts`. One injected service/persistence owns the selected
computer's explicit shared name/instructions catalog. Nothing is published by
creating or editing a private device specialist. Publication and withdrawal use
Owner authority, CAS revisions and idempotent request IDs. Withdrawn IDs retain
their revision so delayed writes cannot resurrect a definition.

Owner clients can retrieve shared definitions. Developer reads require both the
Developer audience and an explicit currently approved project. A catalog read
does not authorize running an agent. Existing project, provider, creation and
per-tool authority remain separate. App-only Viewers cannot reach these RPCs.
The host and Developer outgoing filter recheck access before returning data.

The client adds an explicitly confirmed private device snapshot, with no model,
Space, conversation, schedule, source, credential or tool grant transferred.
Stopping publication blocks subsequent retrieval. Already received text and
device copies are retained; no remote-erasure promise is made.

The optional `songSpecialists` feature gates new RPCs. Old peers retain their
device-only workflows. No polling, provider or listener starts in this module.
