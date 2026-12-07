# Conversation link helpers

Public entry: `index.ts`. This directory keeps the shared codec, authorized host
reads and inert viewer used by read-only conversation links: `app/share/[id].tsx`
and the hosted-share account transport. `format.ts` also supplies the redaction
used by other conversation surfaces.

The local Session handoff export/import sheet was removed by owner decision for
0.2.4. No Workspace More entry, sheet, local bundle model, portable-knowledge
export or summary generation remains. The strict format parser/serializer and
`SessionBundleClient` type stay because the link viewer, hosted shares and the
passphrase redaction test import them.

No new RPC, grant, root layout, desktop bridge or provider adapter is added.
Existing `fetchAgents`, `fetchAgentTimeline` and `getCheckoutDiff` enforce host
access. Links retain the 2 MiB codec cap, unknown-field refusal, redaction and an
inert read-only snapshot; they never restore native history, execute commands or
apply patches.
