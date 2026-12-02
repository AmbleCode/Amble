# Native Git tools

## Metadata scan scheduling (2026-10-16)

Metadata admission checks at most eight entries concurrently and drains every
started check before returning. Each entry still uses the filesystem gateway;
link, hardlink, alternate-store, depth and 20,000-entry bounds are unchanged.
There is no metadata admission cache or directory exclusion. Large non-Git
automation trees inside `.git` count toward the same limit; Git object maintenance
alone cannot remove them. Active release records must retain their owning
workflow and paths. See the [loading diagnosis](../../../../../../docs/implementation/git-loading-20261016.md).

Repository-setting numeric Booleans retain the Git-version range profile. Binary
`0b`/`0B` aliases additionally require a fixed read-only probe against an empty
config file, because Git builds can differ in their C-library integer grammar.
The probe loads no repository includes and grants no write or network authority.

## Git read recovery (2026-10-12)

The unchanged metadata authority scan retains its 20,000-entry and depth bounds.
`GIT_TOOLS_METADATA_LIMIT` reaches the existing client diagnostic owner with
manual maintenance guidance; no automatic maintenance or pruning is added.

Private `snapshotIndex(cwd)` runs the fixed `ls-files --stage -z` command through
the existing owned Git runner with its finite 20 MiB resource ceiling, then
hashes that internal inventory before state-guard construction. Git resolves
normal/split indexes; harmless format or stat-cache rewrites preserve the staged
inventory identity. Actual staged changes still retire the original read. No
inventory is returned by this helper. Repository settings, command environments,
public source/output and stricter Developer bounds retain their existing owners.

See the [recovery record](../../../../../../docs/implementation/git-tools-read-recovery-20261012.md)
for the two reproduced failures, manual repository recovery, retained entry
points and current validation limits. Source evidence does not update an already
running installed Amble app.

## Opt-in merged remote branch cleanup (2026-10-10)

The separate `GitToolsQualification.remoteBranchCleanup` and
`gitToolsRemoteBranchCleanup` default OFF. The public gateway composes the existing
reviewed deletion, per-remote policy store, publication observation, repository
lease and owned-process ports. Session/WSS require actual live Owner and lifecycle
support; hidden controls are not enforcement. Legacy deletion stays denied.

One review pins the exact candidate and base full refs/OIDs on one canonical
remote destination, candidate unprotected policy revision, source and HEAD/state.
Local `cat-file` and `merge-base` reads disable lazy fetching, object replacement
and commit-graph acceleration; fixed private null graft/shallow files prove the
original commit graph.
Unavailable objects, absent refs, same branch, protected/unknown policy and
unproven ancestry deny cleanup. No automatic fetch, batch deletion or new registry,
workspace owner or launcher exists. The existing deletion lease removes only the
candidate; base and local data keep their owners. Private base/policy/lifetime
fences re-admit before effect, queued/deferred native launch and final delivery;
post-effect uncertainty reports UNKNOWN and never retries.

Additive beta.137 DTOs/SDK keep cleanup-purpose tokens/results and exact base
validation separate. Retained Push already publishes the current branch and its
first-push upstream. New arbitrary-ref publication, tag deletion and bulk cleanup
remain unavailable. Separate owner release acceptance and packaged/paired
previous-peer evidence remain required; source qualification is not shipment.
See the [implementation record](../../../../../../docs/implementation/git-remote-cleanup-20261010.md).

## Opt-in reviewed remote deletion (2026-10-10)

`GitToolsQualification.remoteBranchDeletion` and the independently negotiated
`gitToolsRemoteBranchDeletion` default OFF. Explicit qualification composes the
existing publication engine, private per-remote policy store, common-repository
lease, filesystem gateway and owned network lifetime. Session advertises the
capability only with actual live Owner, registered lifecycle and storage ports.
Legacy deletion and the broad publication family stay denied.

Inspection returns a purpose-bound observation of the exact remote name,
canonical destination identity, full branch ref, remote OID and policy revision.
Unknown, protected or absent decisions grant no deletion authority; unchanged
local-only policy grants none on any remote. A single-use deletion review is
reserved before outer guard awaits and re-admitted against source lifecycle,
policy, configuration, OID and Owner immediately before the effect and delivery.
A changed destination is denied before another network observation. Failure after
an effect, including invalidation failure, reports UNKNOWN without retry.
The private synchronous fence also rechecks expiry, Owner and registry epochs
after runner queue waits and inside the Windows owner's deferred native launch.
An admission denial preserves its diagnostic and releases the existing runner
slot without creating a helper; a fresh review is required for recovery.

Strict beta.136 DTOs and SDK validation keep policy-edit, legacy and deletion
tokens/results separate. No bulk cleanup or new arbitrary-ref publication workflow follows; retained Push keeps its owner.
Current checks and the separate release/artifact acceptance limits are recorded
in [the dated note](../../../../../../docs/implementation/git-remote-deletion-20261009.md).

## Opt-in remote protection qualification (2026-10-09)

The independent, frozen `GitToolsQualification.remoteProtection` defaults OFF.
It admits only Owner remote-protection preview/set. Session composes the actual
private ProjectRegistry CAS, WorkspaceRegistry lifecycle, active generation and
live Owner authorization. Missing storage or lifecycle ownership stays unavailable.
The negotiated `gitToolsRemoteProtection` flag reflects those same host gates;
no ordinary product assembly enables it. This capability grants no deletion or
cleanup; separately qualified deletion requires its own flag and fresh review.

Decisions bind project, exact remote name, canonical URL identity and full branch
ref. Unknown/absent decisions remain unknown, independent of unchanged local-only
policy. Private single-use policy tokens cannot serve as deletion reviews. A save
pins configuration, destination/OID, source lifecycle, policy revision and outer
HEAD/state, re-admitting authority before persistence and delivery. Project and
workspace archive/restore or remove/recreate retire even absent-policy reviews.
The store owns and disposes its lifecycle subscriptions. Post-write uncertainty
retains UNKNOWN on the public RPC and never retries. No remote push occurs.

Strict additive protocol beta.135 DTOs and the SDK require the separate flag;
absence preserves previous-peer behavior. Source evidence and remaining artifact
acceptance are in the [dated record](../../../../../../docs/implementation/git-remote-protection-20261009.md).

## Opt-in tag qualification (2026-10-09)

`GitToolsQualification.tagPublication` is a trusted composition input, frozen on
the service, Session and WebSocket server. Missing/false qualification retains
all stabilization denials. Explicit true admits only tag publication and its
matching preview. Hello advertises `gitToolsTagPublication` only with the existing
Git authorization; the broad remote-publication flag and deletion remain off.
No product assembly selects this candidate by default.

The existing engine pins remote configuration, local object, repository state,
source and authority, preserves authored/index/untracked bytes, and owns bounded
network cancellation and final delivery proofs. Each admitted exact effect
selection is consumed before predispatch awaits or failures; restored observations
cannot revive it. Expiry and authority are checked again before dispatch. Unknown
effects require inspection, without an automatic retry. Public denial/revocation
tests retain these host checks independently of UI visibility. See the
[candidate record](../../../../../../docs/implementation/git-tag-publication-20261009.md).

The public feature index composes the existing registered Project/Workspace,
authorization, filesystem, common-repository lease and owned-process owners.
Session supplies trusted ports; clients submit bounded typed reads and an
operation allowlist, never Git arguments, scripts, editor text or patches.

Replay plans, exact sequencer/index checkpoints and recovery intents persist in
a fixed private namespace beneath host `paseoHome`, using the existing atomic
writer. Connecting/readiness checks do not create a namespace, plan or Git ref.
Loading never resumes execution. A content checksum detects corruption; live
HMAC guards remain separate authority. Atomic rename is not an fsync or
power-loss durability claim.

Developer compound mutations admit current and historical affected paths before
the fixed Git command, including both sides of directory relocation, every bounded
linear replay step, staged continuation paths and actual autostash restoration.
The same common-repository lease retains live registration, refs, HEAD/state,
private sequencer marker and authority rechecks. Soft reset remains ref-only;
managed replay retains its separate checkpoint owner. Nonlinear/custom or
unprovable unmanaged replay states fail explicitly. The existing filesystem
gateway also declines a target directory beneath a current regular-file
obstruction for Developer; Owner recovery remains available. This is a source
admission boundary, not an OS hook sandbox or atomicity with external Git.

`gitToolsReplayPlans` covers preview/inspect/save/discard and guarded Abort.
Abort retains the live workspace, HEAD/state, operation revision, exact managed
sequencer/index/recovery-ref and destructive acknowledgement guards. It needs
the existing owned Git process owner, not an available editor.
`gitToolsReplayRuntime` independently gates Start, Continue, Skip, Keep Empty and
Edit. A missing flag grants nothing. Ordinary unowned Git recovery retains its
existing owner and acknowledgement.

The current stabilization scope keeps managed runtime advertisement and readiness
false, including when a trusted runtime owner is injected. The host denies Start,
Continue, Skip, Keep Empty and Edit before repository or editor work. Private
standalone Node and Electron qualification evidence remains preserved for v0.1.8;
it does not enable the current release. An unavailable editor never removes the
independent Plans recovery capability.

The current assembly has no qualified installed Electron ASAR descriptor, so
an installed runtime remains unavailable without that owner. Artifact hashing
uses Electron's physical `original-fs` builtin without changing global ASAR
behavior; logical archive entries remain with the existing descriptor verifier.
Previous installed self-node probes are
prerequisites, not acceptance of this new production helper. Same-user races,
arbitrary external-terminal atomicity, hooks as an OS sandbox and Unix detached
descendant retirement are not claimed. Merge/nonlinear structured plans remain
explicitly unsupported. Remaining recovery/refs, submodule/LFS and installed or
paired-device workflows require their own qualification; full GitDesktop
repository parity is not claimed.

Registered worktree details expose only current same-project registrations
admitted by the source and target authorities. External worktrees are counted
as omitted without publishing their paths or names. Private source-bound
selections support fixed lock/unlock operations under the common-repository
lease. Target registration and canonical metadata are checked again after
target snapshots, and the complete visible target set is re-admitted after
all metadata reads before delivery. A failed post-effect delivery is an unknown
result requiring inspection, never an automatic retry. Existing workspace
create/archive/restore owners remain responsible for their lifecycle; this
read/lock family does not perform global prune or grant source access.

## Current release boundary

`release-scope.ts` defaults deferred settings, publication, remote policy and local
policy families to denied after live authority admission and before parsing,
resolution or effects. Independent immutable qualifications may admit the
source-qualified tag, remote protection/deletion/cleanup and local policy
families; ordinary host composition leaves them OFF. Existing branch switching
and pull/push owners remain unchanged. Independently source-qualified repository
settings also requires its actual registered lifecycle and approved project
authority; ordinary composition remains OFF. Managed replay runtime retains its
separate pending gates.

## Repository-local settings qualification (October 10, 2026)

`createGitSettingsLifecycle` composes the shared source binding through the public
index. Session supplies actual Project/Workspace subscriptions and current
authority; missing ports deny before parsing/resolution/Git. Original review/read
lifecycle, final owned launch and final effect delivery retain their source fences.
The fixed five-key owner preserves index/working/worktree/global boundaries and
reports uncertain post-effect results without retry. Approved Developer project
authority remains required; local/remote protection grants add no settings power.
See docs/implementation/git-repository-settings-20261010.md for source checks,
independent review, default-OFF and separate Main/artifact/paired acceptance.

## Local branch protection (isolated source continuation)

Session composes `createProjectGitPolicyStore` through the public feature index
with the retained ProjectRegistry read/CAS and Project/Workspace subscriptions.
`policy-source.ts` shares lifecycle binding with the remote adapter; local records
remain independent of remote destination identity. Owner-only management uses the
existing strict DTOs/SDK and repository lease. The opaque snapshot token includes
policy revision and registered source identity when qualified.

Qualified local deletion and renaming require explicit unprotected decisions.
Unknown/protected denies; rename checks both full names without transferring a
decision. Native operations and the retained checkout rename owner share final
launch and delivery fences. Developer project authority remains required; local
policy grants no remote effect or amend/reset/rebase/replay authority. Policy,
source or authority retirement after launch returns an unknown result requiring
fresh inspection. Default-OFF hosts keep previous-peer workflows unchanged.
See `docs/implementation/git-local-protection-20261010.md` for current validation,
review and artifact/paired-device limits.

The deferred remote-publication implementation retains fixed command-environment
and physical config identities through final delivery. After its last Git
observation, it rechecks retained config and parent/index evidence plus live Owner
authority before projecting success. A post-effect mismatch remains an unknown
result with no retry or rollback. This internal correction does not advertise or
enable publication. File-local implementation tests admit only their own deferred
family; separate unmocked release-boundary tests continue to prove public refusal.

The supervisor selects the established ordinary daemon worker in packaged and
development layouts. A new desktop replay-worker file cannot change that choice.
The existing packaged runner, environment, IPC, PID lock and shutdown owners are
unchanged; W1 has no qualified frozen worker runtime and is excluded from selection.

See `docs/plan/git-stability-v018-20261009.md` for the scope decision and
`output/git-native-tools-20261008/host/stability-source02.json` for this source
boundary. Previous JS17/SDK and synthetic native receipts remain specific to their
inputs; they do not qualify this later source or a receiving artifact.

## Retained submodule local checkout lifecycle ? October 10, 2026

Submodules read/review/local checkout compose createSubmoduleLifecycle through the
Git public index and existing registered source/Session authority. Opaque review
and module selections retain registry epochs; archive/restore cannot revive them.
The existing owned Git beforeSpawn fence protects queued/deferred native launch.
The Git handler confirms original private result identity at Session's existing
final post-authorization projection for modern and legacy delivery. A retired
read refuses; post-effect retirement reports UNKNOWN and requires inspection,
without retry. Current/historical paths and parent data retain their existing
owners. Trusted missing-port service compatibility still retains lifetime checks.
No DTO/SDK/renderer/locale/capability or submodule network effect is added.
Source checks and independent review: docs/implementation/git-submodule-lifecycle-20261010.md.
Separate Main receiving/compiler and installed/paired/artifact gates remain.

## Registered worktree source and target lifecycle - October 10, 2026

createWorktreeLifecycle composes the shared registry epochs through the public
index and actual Session generation authority. Original source and each target
bind retained pages/reviews; archive/restore cannot revive them. Attempted lock/
unlock consumes its selection. Existing owned beforeSpawn and final post-
authorization modern/legacy Session projection retain the originating proof;
retired reads refuse and effected retirement reports UNKNOWN without retry.
Standalone trusted missing-port compatibility and existing lifetime checks remain.
No new filesystem/network/workspace authority, DTO/SDK/renderer/locale or flag is
added. Existing workspace creation/archive/restore/dirty-safe removal owners stay
responsible for management. Source checks and ACCEPT0 review are recorded in
docs/implementation/git-worktree-lifecycle-20261010.md. Required Main receiving,
installed/paired/artifact gates remain separate; six qualifications stay OFF.

## Worktrees archive and recovery composition - October 10, 2026

Independent frozen worktreeArchiveManagement defaults OFF. Session requires
actual live Owner before the existing registered archive catalogue and at final
delivery; Developer queued projection strips entries and archive cursors. The
WorkspaceDirectory/SortablePager owner returns bounded same-project metadata
without paths or active-store hydration. Existing workspace archive/restore and
dirty-safe teardown owners retain all mutation authority. Additive beta.140 DTO/
SDK negotiation preserves older-host active workflows. See
docs/implementation/git-worktree-archives-20261010.md for source checks and
separate Main/artifact/paired/enablement gates.

## Reviewed remote tags - October 11, 2026

The public index composes createRemoteTagProtectionStore with the existing
ProjectRegistry CAS/serialization and shared policy-source Project/Workspace
epochs. Tag decisions use separate atomic backing bytes bound to project/root/
creation identity, preserving older host project and branch policy reads/writes.
Session supplies current Owner/generation and actual read/CAS/subscription ports.
Independent remoteTagProtection/remoteTagDeletion qualifications and hello flags
default OFF; raw remoteTagDelete and its raw publication preview remain denied.

Existing protection/deletion/publication owners inspect the unpeeled remote tag
OID, bind exact name/canonical destination/full ref/revision, and perform one
reviewed deletion with an exact object lease. Unknown/protected denies; local and
branch grants add no tag authority. The existing repository queue, owned native
launch, network disposal and original private final Session projection retain
authority. Expiry, retirement and effected UNKNOWN require fresh inspection
without automatic retry. Branch policy/deletion/cleanup and Pull/Push keep their
existing contracts. See docs/implementation/git-remote-tags-20261011.md for source
checks, pending independent review and distinct compiled/receiving/artifact gates.
