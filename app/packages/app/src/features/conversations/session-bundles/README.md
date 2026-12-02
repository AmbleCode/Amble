# Session bundles

Public entry: `index.ts`. Workspace header More/Workspace actions on both layouts
composes `useSessionBundleMenu`; its sheet owns export and Import reference.

This is a local, portable human-review format, not provider persistence. No new
RPC, grant, root layout, desktop bridge or provider adapter is added. Existing
`fetchAgents`, `fetchAgentTimeline` and `getCheckoutDiff` enforce host access;
the diff cwd comes from the authorized conversation snapshot. Workspace identity
is checked again before requesting a diff. Directory pages are loaded explicitly.

The v1 strict JSON schema limits UTF-8 input/export to 2 MiB, transcript to 100
entries, individual text to 64,000 characters, and diff to 750,000 characters.
Unknown fields/versions, malformed data, oversize data and unavailable/truncated
host diffs fail closed. Source data is never truncated around possible secrets.

## Selected portable knowledge (v0.2.0)

The existing export review offers **Load available knowledge**, explicit record
selection and **Include selected knowledge**. It reads Memory and only its selected
Knowledge document references through their public, authorized owners. Inclusion
revalidates the exact brief/preference/repository snapshots and selected source
revisions. Memory Off, recall and conversation contribution blocks apply. No
conversation or source file is included merely because it is available.

Adding knowledge selects the strict v2 artifact. Without selected knowledge the
unchanged v1 format remains available, including **Remove knowledge for v1 export**
for older clients. Browser links retain their existing visible-message format and
never include portable knowledge. Both versions retain the 2 MiB cap, redaction,
strict unknown-field refusal, exact clipboard preview and inert reference behavior.

Each selected record carries original computer/project/workspace/conversation,
provider, scope, revision, save time, unreviewed trust, status and supersession.
Its SHA-256 integrity checksum binds the record; this is not authentication or
executable trust. Altered checksums fail import. Redaction happens before the
export checksum is sealed. Native sessions, resume handles, tools and executable
trust remain excluded and omissions are shown before copy.

Import previews every selected record. After **Open reference**, select a current
destination conversation and **Review in Memory**. Current same-origin sources
are resolved under current access; foreign sources remain foreign even if a
destination has a matching path. Missing originals are unavailable. Changed,
withdrawn and superseded records stay reference-only. An eligible decision opens
an editable contribution using the existing Memory model and canonical save action.
Original provenance stays in the proposal text; the destination creates its own
explicit-save origin. Nothing saves on preview, imports provider configuration,
restores native history or performs cross-computer recall automatically.

Retention map: conversation/diff/summary/link owners unchanged; Memory owns scope,
recall, blocked contributions, validation and revision-guarded writes; Knowledge
owns selected source resolution; workspace/current-client guards fence late reads.
`knowledge-format.ts`, `knowledge.ts` and `knowledge-panel.tsx` compose these owners.
Unit/browser fixtures do not establish installed-host or mixed-device acceptance.

Every exported/imported string is scanned, including metadata, tool JSON,
verification and diff. Full PEM/PGP private-key bodies and missing/split END
markers are handled. Embedded tool JSON credential fields, quoted assignments,
tokens, Authorization headers and URL credentials are redacted. Embedded JSON
depth beyond 32 is redacted. This is pattern detection; the preview explicitly
asks people to review other sensitive information. Redaction is not a guarantee
that an arbitrary unfamiliar secret can be recognized.

Export copies the exact redacted preview only after Export to clipboard. The
transcript selection also filters observed command evidence. Command results
are provider observations, not independent verification. Embedded user-message
images are omitted; the host may return projected historical items. Import
previews again and requires Open reference. Its read-only view lives for
the open sheet; closing does not create a durable conversation. No imported
command, diff, provider handle, path or attachment is executed or applied.

`review.ts` reads the exact serialized preview for display only (summary, entry
labels, observed command results, changed paths); the advanced JSON disclosure shows
that same string. UI files: `sheet.tsx` (shell, step state, footer with Back and
one primary action per step), `steps.tsx` (display-only step tracker),
`export-panel.tsx`, `import-panel.tsx`, `review-parts.tsx`. Export Back keeps the
preview and selection; Continue returns to it without reading the host again.

`model.ts` owns state, drafts, request revisions and disposal. Async responses
from an older selection or closed sheet are ignored. Host/workspace/client
generation keys give a newly opened surface its own model. Shared configuration
and composer attachments are separate owners.

Evidence and limits: `docs/implementation/session-bundles-20261003.md` at the
repository root. Server feature tests exercise the existing authorization owner.

The ImageGen-led presentation refresh adds readable purpose lines to export
choices, consistent inset navigation and quieter review metadata. Summary
generation, transcript selection, exact copy, validation and inert import remain
with the existing owners. See `docs/implementation/context-review-handoff-redesign-20261007.md`
for the feature retention map, concepts and actual browser evidence.
