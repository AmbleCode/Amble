# Project lessons in Memory

Public `index.ts` exposes the retained scoped model, themed compact-aware panel,
pure portable provenance contracts and an adapter over existing scoped Memory
persistence. The coordinator mounts it under Project context → Memory with the
current authorized project/conversation's explicitly eligible evidence. Missing
host support is unavailable. A scope-keyed instance retains editable proposal
fields and evidence across disclosures; leaving the scope invalidates responses.
Selected evidence has its own visible kind, ID, revision and conversation rows
with an explicit remove action. These rows remain visible when the available
candidate list changes or clears, so the proposal always shows its exact retained
submitted references. Hiding or reconnecting never silently clears the draft.

Propose → inspect evidence/conflicts → Save reviewed decision uses the existing
Memory save owner. Matching decisions are reused; supersession disables previous
recall. Withdrawal disables normal Memory recall too. Only selected reviewed
current lessons can be added to an unsent request. No transcript observer, new
execution/approval core, broad recall or cross-project confidence promotion.

`createLessonMemoryAdapter` consumes the public project-memory/persistence entry,
rechecks exact scope/brief/repository revisions, contribution blocks and Memory
Off, and preserves origins. It must be scoped to one current project and disposed
with its owner. Portable consumers use `contracts.ts` without importing the UI.
