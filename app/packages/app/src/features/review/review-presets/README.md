# Project review presets

Project context > Automation contains **Project review presets** after the existing
editable automation recipes. Read saved presets explicitly, choose or create one,
edit reviewed instructions plus instruction/document paths and saved decision IDs,
and map each check kind to an existing workspace script name (`lint=lint`, for
example). The exact current fields are the proposal. **Save presets** persists a
versioned worktree-scoped `.amble/review-presets.json` through the Owner-only host
service. Unsaved edits survive section folding and reconnects; reload/removal has
an explicit proposal/discard confirmation. A save never sends a request or runs a
script. Invalid partial fields cannot submit an older valid value.

**Preview saved policy** resolves the exact saved policy/references and check setup.
**Add policy to request** revalidates that preview then uses the existing unsent
composer/draft owner. Base references are included as pinned text rather than
attaching a current-worktree file under a historical citation. The host source is
visible; configured policy is not evidence of execution.

Review result > **Review policy and checks** reads only the selected computer's
qualified default remote base (`origin/HEAD`) pinned to a commit. It does not claim
the selected PR/native review target's policy. Missing qualification, missing policy,
denial and older-host states stay unavailable. Commit and merge approved presets
into that base through existing Git owners; reading never fetches or changes Git.
The existing native review target/provider action remains independent.

The retained model fences client/workspace/visibility changes, generation identity,
late success/rejection, exact preview digests and draft application. No automatic
host read, save, recall, check execution, polling or provider call occurs. Current
script declarations and permissions remain with the workspace script owner; base
policy does not authorize arbitrary executable contents. See the server feature
README for trust, scan and receipt limits.

Model tests cover explicit save/version/use, retained selection drafts, final-preset
removal, invalid check edits, source change/denial, and late scope replacement. The
real themed RN Web fixture covers editable desktop/compact proposals, preview/use,
base policy, five separate checklist rows and unavailable states. These captures
are browser fixtures and do not establish installed or live-provider acceptance.

An existing REVIEW.md can be added to instruction file references; no separate policy-file interpreter is introduced.
