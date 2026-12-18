# Compare implementations

**Development builds only (owner decision for 0.2.6).** `availability.ts` hides the settings
switch and workspace menu entry, and the direct route redirects, in every other build. The rest
of this page describes a development build.

Device-local, default-off experiment on Settings > Extend > Experiments.
Workspace More > Try two ways opens the current computer/project/workspace's
comparison. Turning it off hides new starts and leaves Saved comparisons
read-only. It does not stop agents or remove worktrees.

`index.ts` composes Settings, the workspace menu and a guarded route. `model.ts`
is a plain model with injected persistence and host operations. `runtime.ts`
adapts existing workspace/agent creation, current authority, cancellation,
merge-to-base and guarded archive. No host protocol, provider runtime, scheduler
or filesystem executor is added. Source-only intake and validation limits are in
`output/kilo-compare-20261023/HANDOFF.md`; the flow/retention map is in DESIGN.md.

The initial slice uses one text task and two configured agent profiles. Both
managed worktrees must resolve to the same clean captured HEAD before a provider
starts. Failed/uncertain preparation is retained without retry or rollback.
Canonical workspaces retain independent tasks, stop, Changes, Tests and review.
Only the selected comparison mounts its two diff subscriptions. Hidden pages
release directory demand and disable diff subscriptions; no polling is added.

Use this one rechecks both agent states, clean source, reviewed source HEAD and
the unchanged target branch/HEAD before invoking existing merge-to-base with
`requireCleanTarget`. Existing host/project authorization and merge guards remain
final. These separate client reads do not create an atomic commit lock. An
unknown merge is not replayable here; inspect the real workspaces/Git state.
Archive other run requires a separate confirmation and preserves the existing
host refusal for dirty worktrees. Agent creation explicitly sets autoArchive off
and gives both agents the same instruction to leave integration and cleanup to
explicit controls. This instruction does not add a provider filesystem sandbox.

Prompts, profile selections, allocation IDs and result metadata are stored on
this device under exact host/project/workspace/directory keys. One key per record
avoids a shared journal index. History has a 20-comparison bound; no eviction or
cleanup runs automatically. Malformed/unreadable storage is unavailable. Diffs
are current authorized projections against the captured base; tests are the
project-tests owner's historical evidence with unknown current freshness.

All locale resources explicitly include English fallback for this new experiment.
No Kilo code/assets/dependencies were copied. Source-only tests are authored but
not executed; only the integration owner's composed-tree checks can qualify them.
