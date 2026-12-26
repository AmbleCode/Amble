# Protected checkpoint restoration

Public entry: `index.ts`. The Claude adapter observes foreground Write/Edit hooks;
`RewindFilesystem` uses the existing scoped file reader and source policy.
`ClaudeRewindCoverage` retains bounded pre-edit bytes, checks the expected native
tool result, and tracks post-edit revisions. `RewindReviews` owns bounded,
short-lived, one-use actor/agent/message/mode/workspace/cwd/session-bound reviews.

The first capture permits existing manual changes in unrelated tracked eligible
source files. Their revision identities form a bounded exclusion baseline: an
observed edit to any of those files invalidates coverage, and they never become
restore targets. They must remain unchanged through observation, review and apply.
Subsequent **known agent dirty changes are supported**. User divergence, untracked files, unobserved tools
(including Bash, NotebookEdit and background helpers), concurrent edits,
unacknowledged/missing historical coverage, changed HEAD, unsupported source
paths, missing/new/deleted files and linked targets/parents refuse file restore.
Bounds: 32 observed anchors, 64 edits/files, 128 KiB per file, 256 KiB total
current+target preview, 32 KiB Git output and 5-second Git command timeout.
Evidence is ephemeral; resumed/historical conversations have no inferred coverage.

SDK dry run provides checkpoint availability, file names and line counts, **not
target bytes**. Target bytes shown in the review come from observed host-owned
checkpoints. A reviewed apply never calls native `rewindFiles(..., {dryRun:false})`.
The manager holds the run lock, consumes the review, and composes the existing
`FileCheckpoints.write`/revision-checked filesystem writer. Each write saves a
recovery checkpoint and rechecks current authority/revision before replacement.
Conversation-only restoration and the conversation part of combined restoration
retain native provider lifecycle ownership. Successful file restoration rebases
observed revisions; failed or unknown application invalidates that coverage.

This uses the gateway's existing concurrency/OS boundary; it is not a claim of a
multi-file transaction or an atomic compare-and-swap against arbitrary processes.
Partial failures preserve recovery checkpoints and require inspection before retry.
SDK/CLI link skipping is never relied on: older runtimes must not write through
links via a native rewind transport. Native `/rewind` and unreviewed file APIs
direct people to message Undo rather than bypassing the protected write owner.

## The provider's own file rewind

Only where a review is refused, and only when the person presses twice (`providerRestore` on the
rewind request, host flag `providerFileRewind`). Nothing falls back to it. The provider writes the
files, so there is no preview and no recovery checkpoint. Before it starts, the same permission,
project and source checks run; where the provider lists its files (`listProviderRewindFiles`) each
is also checked for peer claims, links and leaving the project (`provider-restore.ts`), and where it
cannot, any peer claim on the branch refuses. `revertFiles` and `/rewind` on Claude still refuse.

Session owns permission admission, current project/workspace/source authorization,
peer-claim checks and outgoing rechecks. Existing Developer rewind denial is
unchanged; pairing/app viewing grants no source access. New clients require the
optional `safeRewindPreview` host flag. Old clients' conversation-only Undo remains
usable; file requests without a valid review refuse. Other providers' unqualified
file restores remain unavailable through this protected path.

The UI's existing fork owner prepares an unsent history draft. New worktree
creation starts from a selected Git revision; original authored/untracked files
stay in the original workspace. A same-workspace conversation shares files and
is labelled accordingly. Neither path sends a provider prompt during preparation.

See [implementation and evidence](../../../../../../docs/implementation/research12-safe-rewind-20261008.md)
and [human acceptance guide](../../../../../../docs/validation/research-12-20261008/05-safe-restore-manual.md).
