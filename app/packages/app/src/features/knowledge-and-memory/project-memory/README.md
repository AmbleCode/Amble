# Explicit project brief and repository memory

## Reviewed conversation capture

After loading the brief, **Save project decision** proposes guidance from one of
the latest 20 user/assistant messages in the selected project conversation. Tool
outputs and thoughts are excluded. The exact proposed title/text remain editable;
only **Save decision** persists them. Capture retains the original conversation,
provider, message and timestamp; source message citations are ordinary editable
entry text, retaining the strict portable v1 file contract. Entries preserve their
original origin through later corrections. **Undo capture** restores the exact
previous form, including an unfinished edit. Selection never sends or saves.

The composer/context owner supplies only the currently scoped conversation stream.
A captured draft survives navigation but refuses saving under a different
conversation/provider. Contribution blocking, memory Off, fresh filesystem
authorization, revision conflicts, correction/removal and explicit recall retain
their existing owners. No automatic extraction, recall or cross-worktree merging
is introduced by capture. Existing explicitly selected repository scope remains
with the separate repository-memory owner.

Project context → Memory composes this feature through `index.ts`. `model.ts` owns
the retained decision form, operation generations, selection and persistence controls.
`repository.ts` calls the existing authorized project filesystem gateway, never a
second storage or authentication service. No provider starts or automatic extraction runs.

`contracts.ts` is the pure public entry for validation/data contracts. Non-UI
knowledge consumers use it rather than the root entry that exports the panel.

The supplied `cwd` remains the current workspace checkout. Its existing brief and
selected source paths stay there. Memory scope defaults to **This worktree**;
**This repository** explicitly overlays stable decisions/conventions from linked
worktrees on this source computer. **Off** retains entries/drafts and disables
decision saves/recall. Knowledge document selection retains its existing owner.
No automatic extraction, provider-memory editing or cross-computer sync runs.

`repository-memory.ts` composes the existing brief and the separate, strict
`.amble/memory-scope.json` preference and `.amble/repository-brief.json` artifact.
The latter belongs to the main checkout reported by the host checkout-status
owner, which resolves Git common-dir. A Git link grants no filesystem access:
every target checkout still goes through the authorized filesystem gateway.
Unavailable/missing host identity or denied main-checkout reads remain unavailable;
the scope selector can restore worktree/off operation without accessing that root.

Local kind/title matches win. Repository matches use the newest explicit save
timestamp, with a deterministic ID tie-breaker; older/overridden entries remain
stored and their count is visible. New duplicate keys are refused for explicit
editing instead of replacement. Repository provenance adds a source-worktree label,
current author agent (or manual), save time and actual reviewed base revision,
while retaining the decision's original origin. Removing a source worktree does
not delete those entries. Repository labels/recall expose no absolute root paths.

The unchanged portable `.amble/project-brief.json` has a strict Amble owner/version marker,
40 entries, 4,000 characters per entry, 12 selected document paths, and a 128 KiB
read/write bound. Existing non-Amble or malformed content is refused without replacement.
First save creates the directory and an exclusive empty file through the entry owner;
a concurrent creator is a conflict. An interrupted empty-file creation is recoverable.
`storage.ts` supplies the same bounded create/read/write adapter for all three owned
files; preferences have a separate 4 KiB bound. Subsequent saves use the revision
and modified time from the actual read. Conflicts
require explicit reload, retain the editor, and never use an overwrite fallback.

Decisions, conventions and open questions retain their explicit-save origin,
conversation/provider if selected, original save time and edit time. Editing preserves
the original origin. People can remove entries, disable individual or project recall,
and block/allow explicit contributions from the current retained conversation. Manual
entries have a truthful manual origin; there is no invented provider identity.

Recall is explicit selection and **Add selected decisions to request**. The model
re-reads and requires the same local, preference and repository revisions and host
repository identity before returning ordinary reference
text to the existing `onUse`/attach-note draft owner. Nothing sends automatically,
writes provider instructions or grants permission. Editing/removal does not erase
text already inserted in older requests. Current instructions and permissions remain
authoritative. Reopening/reconnecting requires a fresh load; drafts survive and late
responses cannot repopulate a closed model. Computer/project/workspace/cwd identity
belongs to the existing keyed composition; no shared cross-project cache is added.

## Native memory audit and retained owners

Claude's existing adapter supplies `settingSources` for user, project and local
configuration. Amble does not inspect or alter provider-generated memory or advertise
its loaded state. Codex's account-handoff module supplies reviewed historical data
with current-instruction/permission caveats; it is conversation continuity rather
than shared project memory. Existing design-context references remain device-local
approved draft inputs, and conversation-handoff imports remain inert reviewed context.
This brief is a separate explicit user-owned artifact, never a native memory claim.

## Gateway limits

The existing full-owner gateway denies paths escaping the canonical approved root
and enforces bounded reads/revisions; it follows symlinks whose targets stay inside
the root. Blanket symlink rejection is not exposed by this client port. The remote
developer source policy excludes `.amble`, so those grants may deny this feature.
Do not broaden a grant, silently fall back to client storage, or claim strict
symlink/remote acceptance. Older hosts without read revisions cannot save/recall.
The integration request is recorded in `output/docs-research-implementation-20261008/memory-integration.json`.

Legacy clients retain their strict v1 brief unchanged and ignore the separate new
files. Old hosts without common-dir-derived checkout identity retain worktree
memory; repository opt-in is unavailable. No protocol message or grant changes.

Focused model/gateway-adapter tests and real themed sheet browser tests live here.
They use injected host fixtures, not installed-host or physical-device acceptance.
The repository-memory extension's current source-only handoff and pending checks
are recorded in `output/kilo-memory-20261023/HANDOFF.md` and the release test ledger.
