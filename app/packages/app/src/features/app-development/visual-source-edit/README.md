# Visual source edit

The local Electron browser pane composes this feature through `index.ts`, after
the existing inspector selects a real guest element. Visual controls retain
bounded Amble token choices and all export paths. **Review source edit** opens an
explicit stylesheet review; opening either sheet never writes a file or starts
an agent/app.

This first slice supports an existing UTF-8 global `.css` file up to 64 KB on an
online same-computer host advertising `workspaceFileEditing`. The user supplies
the relative project stylesheet path. The guest must load that exact local link
or Vite global stylesheet, and its loaded bytes must match the reviewed project
file. There is no inferred React/component/framework source mapping. CSS modules,
preprocessor/native/private remote previews and mismatched source are unsupported.

Review shows an actual source append diff. Existing stylesheet bytes, rules and
project tokens are retained. Apply uses the existing `DaemonClient` Files gateway
with `expectedRevision` and `expectedModifiedAt`, preceded by a guarded checkpoint
when advertised. Host authorization, filesystem isolation and automatic save
checkpoints retain their owners. The original guest node and document, host,
workspace, project and presentation state are fenced before mutation.

Source saved and preview verified are separate states. Verification rereads the
saved source, checks loaded stylesheet bytes, and compares actual selected-node
computed styles with the bounded values. It never styles that node, reloads the
guest or claims a copied snippet was persisted. Check preview styles can observe
a later HMR update. A reviewed inverse diff supports reverting the original bytes
only while the saved revision remains current. Files preserves drafts and offers
durable checkpoint history after the review closes.

`model.test.ts` and `integration.test.ts` cover bounding, gates, race denials,
redaction, disposal, verification and revert. `source.acceptance.tsx` is an
isolated real-browser acceptance suite with a disposable Vite project and the
existing filesystem/checkpoint services; its fixture starts no provider. Run it
from `app/packages/app` with
`node ../../node_modules/vitest/vitest.mjs run --config src/features/app-development/visual-source-edit/browser.config.mts`.
The explicit acceptance name keeps the separate fixture out of unrelated browser
suites; it is a required scoped check for changes to this feature.

Evidence and retained-flow mapping: [implementation record](../../../../../../docs/implementation/visual-source-edit-20261008.md).
