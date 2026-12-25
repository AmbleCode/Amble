# Project review policy and check receipts

The public `createProjectReviewService()` composes Owner-authorized Session access,
the existing project filesystem gateway, bounded read-only Git operations and the
existing workspace script lifecycle. It creates no terminal, provider, process
runner, schedule or permission store. `project-review-session` supplies the exact
current computer/project/workspace admission and final transport fences.

`load`, `save`, `preview`, `checkStart` and `checkRead` use the dedicated additive
protocol contract. Policy documents are strict, bounded, versioned JSON at
`.amble/review-presets.json`. Saves use content compare-and-swap plus the existing
file gateway's expected file revision, serialization and write authorization.
Changing a preset requires an increased version. Worktrees do not merge stores.

The `base` source resolves only the host's `refs/remotes/origin/HEAD` symbolic ref
to an immutable commit. It reads the policy and referenced instruction/document/
explicit-decision bytes from that commit. Missing qualification/content stays
unavailable; there is no feature-worktree fallback. This is the **default remote
base**, not the chosen PR base or the native review target. No fetch is implicit.
The `worktree` source is editable authoring content and is labeled accordingly.
A preset must be committed and reach the qualified remote base before it appears
as trusted base policy. Missing or recall-disabled decision references fail closed.

Preview binds the policy, source excerpts, decision source, check names and exact
current script definition revisions into a digest. Application re-previews before
adding the exact unsent request. Session revalidates sources before sending results.
Only supported document paths enter references; bounded text is not executed.

Checks reference only exact existing declared `type:script` entries. Services and
missing declarations are unsupported. A trusted policy does not bless the current
worktree's executable script contents: those keep their existing setup, explicit
Run check action and host permission owner. The injected launch admission verifies
the exact declared definition, idle state and current authorization at dispatch.
Running checks remain owned by workspace scripts; hiding the panel does not stop
unrelated work. Check evidence is refreshed explicitly, without hidden polling.

Receipts retain actual execution/terminal IDs, start/end times and exit codes.
Lint/type/build exit zero is labeled a command pass. Test/browser exit zero is only
process completion; supported structured test evidence stays in Project tests.
Before/after/current bounded Git/file scans establish timestamped content identity,
not continuous monitoring. Limits (2000 paths, 4 MiB/file, 32 MiB total), unsupported
files, unavailable source or lost execution history produce unknown freshness.
Changes to source or script configuration make evidence stale. At most 200 receipts
are retained per Session service; reconnect/restart does not synthesize history.
Existing Review archive export retains bounded receipt metadata with unknown
historical freshness. No command output, source hunks or credentials are exported.

`index.test.ts` exercises real temporary Git repositories and filesystem gateway
writes, immutable base isolation, CAS/versioning, access denial, stale previews,
existing script port invocation, source/config invalidation and final egress checks.
Browser fixtures are separate renderer evidence, not installed/remote acceptance.
