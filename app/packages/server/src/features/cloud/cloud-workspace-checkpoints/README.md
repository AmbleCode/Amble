# Cloud workspace checkpoints

Import through `index.ts`. `CloudWorkspaceCheckpointService` owns explicit,
hash-bound file reviews, committed local checkpoints, authenticated transfer
receipts and conflict-aware return. It starts no listener, provider or process.
The composition owner supplies current host/project authority and transport;
an independent cloud control service cannot use this module to read a PC that is
offline.

## Composition

Construct the service with:

- `filesystem`: `createProjectCheckpointFilesystem({resolveRoot, readGit?})`.
  Resolve the workspace root from current approved-project registries. Never
  accept a root from the request. The adapter uses the existing filesystem
  gateway for bounded reads, regular-path admission, revision-checked imports
  and deletion. `identity` fences root changes. Registry mutations and grants
  must also invalidate outstanding work through `service.revoke(scope)`.
- `store`: `createFileCheckpointStore({directory})`, with a host-private absolute
  path outside project source. Snapshot files are content addressed; temporary
  files are flushed before atomic rename. POSIX also flushes the directory.
  Windows guarantees process-restart recovery; power-loss recovery is not
  established. No incomplete temporary file is discoverable as a checkpoint.
- `authorize(scope, operation)`: live Owner/approved Developer checks for the
  exact principal, project, workspace and cloud computer. Pairing or app-only
  Viewer access does not authorize checkpoint access. Keep route authentication
  before parsing. Checkpoint possession is never an access grant.
- `transport`, when configured: `put(scope,bundle)` and `get(scope,revision)`.
  Authenticate the exact scope and enforce server-side bounds. `put` must be
  idempotent and acknowledge the revision only after durable remote storage.
  The adapter owns cancellation/revocation of its in-flight network request;
  service checks authority again before storing or delivering its result.
- `validateContinuation`, optionally: canonical history's existing authority
  validates `{agentId,historyRevision,summary}` before capture and confirmation.
  Without this hook, continuation capture is denied. Store/transport access to
  these references must retain the canonical history owner's grants.

Call `close()` at teardown and await its drain. All operations are serialized
per scope; the file store serializes its bounded disk writes. Use one store
instance per host-owned directory.

### Source-host RPC and production broker

`createCloudCheckpointHostPort({hostId,webAccessEnabled,store,resolveWorkspace,resolveBinding})`
composes the service for authenticated host sessions. `resolveWorkspace` returns
the local registry's `{projectId,root,revision}`. The production
`createConfiguredCloudCheckpointBindingResolver({endpoint,hostId})` supplies
`resolveBinding` against one operator-configured HTTPS control origin. It uses
the broker's fixed `/v1/cloud-checkpoint-bindings/verify`, `/put` and `/get`
routes, rejects redirects, and bounds streamed responses and request time.
Only a narrow transfer capability enters this transport; no provider credential
or account bearer is accepted by the feature.

`webAccessEnabled()` reads this source computer's current host-owned permission.
Bootstrap injects `webAccess.state().enabled`; the checkpoint module does not
construct or mutate the Web Access owner. Authentication stays ahead of parsing.
Off permission denies with `CLOUD_CHECKPOINT_DENIED` before broker
binding/capability authorization. Live operation checks, continuous checkpoint
ticks and outgoing replies retain that gate alongside actor, project, root,
expiry and capability checks. A selected computer's permission is not an
account-wide switch. Disabling it sends no Cloud VM stop/delete command and
does not terminate tasks running on that Cloud computer or other computers.
When a continuous tick observes permission off, it revokes that run before
broker authorization/upload. Re-enabling Web Access does not restart that run;
continuous checkpointing retains its explicit opt-in owner.

Session receives the port through `SessionOptions.cloudCheckpoints`.
`VoiceAssistantWebSocketServer.setCloudCheckpoints(port)` updates existing and
new sessions without another constructor argument. It advertises optional
`server_info.features.cloudCheckpoints`. `DaemonClient.cloudCheckpoint(request)`
requires that feature and validates the exact response workspace, cloud computer
and action. `cloud.checkpoint.request` and `.response` require `workspace.write`;
Developer inbound and outgoing data also recheck the exact local workspace.
App-only access is denied. Missing configuration reports unavailable.

The first `bind` request carries an opaque, short-lived capability from the
account-owned control action, through the existing encrypted host session.
The renderer neither chooses the endpoint nor supplies a root, project or
principal. The broker verifies the actual host, local workspace and project,
then returns the stable transfer scope. Bind returns `{scope,status}` so the
client can pin that exact scope. The capability is not part of any review,
response, log or persisted host checkpoint.

**Local IDs and transfer IDs are different authorities.** The manifest scope
contains the control account/project/transfer workspace/cloud computer. Both
computers retain that identical scope. Host actor and local registry IDs stay in
the independently authorized binding and RPC envelope; they are never substituted
into a downloaded manifest. Each stage checks both current local authority and
the broker's live capability. Root/revision changes, expired capabilities and
revocation invalidate admission rather than broaden the manifest scope.

The same Session/WebSocket composition accepts optional
`cloudRuntimeAdmission`, through their `setCloudRuntimeAdmission` setters. On
explicitly configured cloud runtimes it fences new requests before delivery,
drains admitted work and returns `CLOUD_RUNTIME_QUIESCING` for new admissions.
Cancellation, revocation and existing completion lanes retain their direct
authority owners. Ordinary hosts without that injected gate keep their existing
request lifecycle. Runtime workload inspection, background AgentManager/terminal
admission and VM stopping remain with the cloud runtime owner.

## Workflow and public replies

1. `prepareCheckpoint(scope,{paths,parentRevision?,continuation?})` reads only
   explicitly selected project paths. It returns `{reviewId,revision,manifest,
   expiresAt}` without source bytes or continuation text. Selection includes
   explicitly absent paths for deletion tracking. The private bundle retains
   byte-exact content, including uncommitted edits and supported binary assets.
2. `commitCheckpoint(scope,{reviewId})` rereads selected content, Git metadata,
   root identity and live authority. An edit, expired review or changed Git state
   requires another review. Reviews expire after ten minutes and are one use.
   Commit returns `{revision,manifest}` and performs no upload.
3. `uploadCheckpoint(scope,{revision})` transfers the immutable committed bundle.
   Only a matching acknowledgement persists `{revision,syncedAt}`. An offline,
   failed or incomplete transfer retains the previous successful receipt.
4. On the cloud computer, retain the departure revision as the explicit
   `parentRevision` of a return checkpoint. `downloadCheckpoint(scope,{revision})`
   verifies scope, manifest digest and every content digest before local storage.
   Download returns metadata only and does not modify project files.
5. `prepareReturn(scope,{departureRevision,returnRevision})` loads both local
   checkpoints, requires the explicit departure lineage and compares departure,
   current local and cloud file hashes. A cloud-only edit can apply where the
   local file still equals departure. A divergent local edit is a conflict.
   Equal content or a cloud file unchanged from departure requires no write.
   Local branch or HEAD changes block automatic application. The response has
   `{reviewId,departureRevision,returnRevision,localGit,cloudGit,gitConflict,
   files:[{path,departureHash,localHash,cloudHash,action}],expiresAt}`.
6. `applyReturn(scope,{reviewId})` consumes that exact review and applies only
   nonconflicting files through the gateway's revision fence. It preserves
   unrelated work, Git branches, the index and conflicts. Mid-operation failure
   reports `partial` with `applied`, `conflicts`, `failed` and a diagnostic code;
   it never silently retries or overwrites newer local changes. Repeating an
   apply token fails. Preparing again sees already applied files as unchanged.

The cloud runtime owner must explicitly materialize the uploaded checkpoint into
its own approved project. This module does not bootstrap a VM, create grants,
restore a Git repository or launch an agent. Return creates a selected file's
missing parent chain through the existing gateway's optional `authorizeCreate`
fence. It rejects linked ancestors and competing files; a failed partial apply
can leave harmless newly created directories and reports each failed file.

## Latest revision and safe return

Optional `server_info.features.cloudCheckpointSafeReturn` enables `latest` and
`return.sync` through the existing source-host RPC. `latest` reads the broker's
durable latest receipt (cloud return if present, otherwise source). It does not
replace `lastSuccessfulSync`, which remains the source's upload receipt.
`return.sync` downloads the requested immutable return, compares it with the
explicit retained departure and applies only nonconflicting changes using the
same three-way comparison, live restore authority and gateway revision fences
as reviewed return. Conflicts and partial results remain available for a fresh
`return.prepare` review. No background consent or conflict resolution is added.

The full automatic project-sync gap and the app contract are recorded in
[`cloud-file-sync-20261107.md`](../../../../../../docs/implementation/cloud-file-sync-20261107.md).

## Automatic project sync (`project-sync.ts`)

Optional `server_info.features.cloudProjectSync` enables `sync.status` and
`sync.control` on the same source-host RPC, and is advertised only when the
composition supplies a durable `ProjectSyncGrantPort`. `sync.control enable`
requires an owner session, Web Access and the live binding that carried an
`lsg_` automatic-sync grant; a plain ten-minute ticket is refused with
`CLOUD_CHECKPOINT_UNAVAILABLE`. Only `grantId` and the report reach the app.

Per consent (one project, source host and cloud computer) a runner seeds the
whole eligible project, then uploads changed snapshots after a debounced
`watch()` callback or a periodic reconcile scan. Every pass checks, in order:
Web Access, the owner's cloud switch (when the composition supplies
`cloudSwitchEnabled`), the signed-in account (`signedInAccountId`), the live
registry project/root/revision, and the control grant. Any change revokes the
consent and calls the control self-revoke; a 403 discards the credential.

A cloud return newer than the retained departure is applied before any outward
push. Nonconflicting files apply through the ordinary three-way comparison,
restore authority and gateway fences. Divergent local edits, late edits and
branch/HEAD changes leave `state:"conflicts"` with the paths and revision;
`sync.control resume` is refused until the explicit `return.prepare` /
`return.apply` review for that exact revision completes (`noteReturnReviewed`).

`scanProjectFiles` lists through Git when the root is a work tree (honoring
.gitignore, including untracked files), otherwise walks without following links.
It reports excluded, secret, oversized, blocked, symlink, unsupported-name,
case-collision and over-limit entries instead of omitting them silently. A
project over the 1,000-file/16 MiB caps is never uploaded partially. States are
`off`, `starting`, `syncing`, `up_to_date`, `paused`, `over_limit`,
`unavailable` and `conflicts`; `up_to_date` requires a broker-acknowledged
receipt from this host, and `lastVerifiedSync` is null in every other state.

`createFileSyncConsentStore` persists `<host-home>/cloud-sync/consents.json`
atomically and fails closed on an unreadable record. `sync-grants.ts` stores the
control credential as an AES-256-GCM ciphertext per consent with an owner-only
key, never in the app, a URL, a log or a project file.

## Continuous checkpoints and limits

`setContinuous(scope,{enabled:true,revision,intervalMs?})` is a separate opt-in
for the exact paths in a committed checkpoint. It starts after the chosen
interval (30 seconds to one day, default one minute), validates the selected
files again and transfers only changed snapshots. Each acknowledged changed
upload advances the chain parent to that revision, so later changes continue
from the broker's current latest instead of conflicting after one sync. New paths
are never discovered or uploaded automatically. Failed unchanged transfers reuse
their content revision. `setContinuous(...,{enabled:false})`, revocation and `close()` stop the
owned timer. The opt-in is held for this service lifecycle and is not silently
reenabled after host restart.

`getStatus(scope)` reports
`{continuous:{enabled,intervalMs,paths,lastError},lastSuccessfulSync}`. The last
successful sync is durable and remains visible when a later transfer fails.
Unknown or unavailable reporting never becomes an assumed successful sync.

Each snapshot is limited to 1,000 files, 1 MiB per file and 16 MiB total.
Selections are portable relative paths, with no traversal, duplicate case/Unicode
aliases, symbolic links, junctions or multiply-linked files. Dependency/build
directories, Amble runtime state, common credential paths and recognizable
credential content are blocked on every capture and received bundle. Supported
binary assets are explicit selected images/fonts; other content must be UTF-8.
Heuristic credential detection cannot guarantee that arbitrary application text
contains no secret; selection and explicit review remain necessary.

The default file store permits 256 checkpoints and 256 MiB total, configurable
by the composition owner. A full store blocks new snapshots and preserves old
ones; it never silently deletes history. Reviews have a count cap and a 32 MiB
total retained-file cap. Quotas, retention/export/deletion UI and cloud-provider
storage policy retain their separate owners.

## Carrying the conversation (`context-carry.ts`)

Provider sessions are never migrated (ADR-0084) and no resume handle is created. A handoff may
add a bounded, redacted conversation summary and a canonical-history reference.

- `captureCarriedContext({webAccessEnabled,history,validateContinuation},scope,selection)` runs on
  the source host. Web Access off throws `CLOUD_CHECKPOINT_DENIED` before any history read or
  authority call. The injected `history` reader (the canonical history owner) must return only
  conversations this principal may read in this project; null is denied. The same
  `validateContinuation` authority then approves `{agentId,historyRevision,summary}`.
  A denied or failed check returns `{status:"not_carried",code,message}`; the file handoff may
  proceed without context and the message says so. Pass a captured `continuation` to
  `prepareCheckpoint`, which re-validates it.
- Scope is the user's selection: `{mode:"current"}` (default) or up to five explicit agent ids.
  The first is the canonical reference. Lines containing credentials are replaced by
  `[redacted]`; only message role and text are read, never provider state or other projects.
- Summaries cap at 8,000 characters (1,200 per message). Newest messages are kept and the
  omitted count is stated, deterministically for identical input.
- `startCloudAgentWithCarriedContext(starter,downloadedBundle,scanner?)` on the cloud computer
  labels the summary as handed-off reference data from the source computer, bounds it, and runs
  the optional injected advisory scanner. A flagged or failed scan adds an advisory; it never
  blocks the start. The starter port is supplied by the cloud runtime owner; no agent is
  started by this module's imports.

**Not carried:** running processes, provider session state or resume handles, environment
variables and credentials, other conversations or projects, unselected history. The cloud agent
is new and sees only the summary and the checkpointed files.

Tests: `context-carry.test.ts` (fixture cloud agent receives the summary; denied or failed
validation; Web Access off; deterministic truncation; another principal denied; redaction).
These are source fixtures, not live acceptance.

## Preservation and validation

Bootstrap enables source-host RPC only with the operator-fixed HTTPS broker
origin `LYRE_CLOUD_CHECKPOINT_CONTROL_URL`. It resolves current local registry
scope, injects the configured resolver and `<host-home>/cloud-checkpoints`
private store, and drains the port on normal shutdown and startup failure.
No global account credentials are configured on the source host.

| Existing behavior                                       | Owner / new entry                                                       | Verification                                                                                                                |
| ------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Approved-project containment and editor revision fences | Existing file-explorer gateway, composed by filesystem adapter          | `filesystem-store.test.ts`: real disk CAS, linked-path and hardlink denial                                                  |
| Uncommitted project files and Git base/branch           | Private committed bundle; metadata-only review                          | `service.test.ts`: byte hashes, dirty Git retention, stale review denial                                                    |
| Canonical history and provider lifecycle                | Existing history/agent owners; validated reference and separate summary | Context-reference tests; no process or agent replay API exists here                                                         |
| Existing local drafts/edits and Git index               | Conflict review and gateway CAS; no branch/index mutation               | Three-way return, late edits, deletion/new-file and duplicate-apply tests                                                   |
| Revocation and app-only isolation                       | Injected live host authority and `revoke`                               | Deny-before-read, upload revocation and multi-file partial-outcome tests                                                    |
| Source-computer Web Access                              | Injected `webAccessEnabled()`; existing local permission owner          | Host-port denial before broker, live operation/continuous and outgoing-result checks selected; pending integrated execution |
| Offline transfer and durable recovery                   | Atomic private file store and acknowledged revision                     | Reopened-store readback, tampering/incomplete records, offline and quota tests                                              |
| Cross-host identity and trusted destination             | Verified source-host binding and stable cloud scope                     | `host-port.test.ts`: different local IDs, cross-actor/host denial, return across two isolated source roots                  |
| Credential and transport scope                          | Configured HTTPS broker resolver                                        | `configured-transport.test.ts`: fixed endpoint, wrong scope, revocation, oversized/redirected/failed replies, timeout       |
| Session dispatch and safe stop admission                | Existing Session/WebSocket, injected feature ports                      | `session.test.ts`: live grant/root fencing, denied Viewer lane, drain and completion/cancellation preservation              |
| Automatic project discovery and exclusions              | Host-side Git/walk scan inside the approved registry root               | `project-sync.test.ts`: untracked files, `.gitignore`, secret/size/symlink/case reasons, over-limit without partial upload  |
| Durable consent and grant revocation                    | Private consent store plus control self-revoke                          | `project-sync.test.ts`: idempotent/replace, fail-closed read, Web Access/cloud switch/sign-out/account change revoke        |
| Safe return before resumed push                         | Existing three-way return and restore fence                             | `project-sync.test.ts`: applied return reparents next upload; conflict needs the exact completed review before `resume`     |
| Private grant credential storage                        | AES-256-GCM per-consent file, owner-only key                            | `project-sync.test.ts`: round-trip, tamper/linked-file denial, release removes even when self-revoke is offline             |

Focused commands (run one file at a time, `--bail=1`): the nine files in this
directory, `packages/protocol/src/cloud-workspaces.test.ts` and
`packages/client/src/cloud-workspaces.test.ts`. All passed after the
2026-11-07 refactor. Existing Cloud Save, Developer session, authorization and
file-explorer suites are affected dependencies, alongside protocol generation,
Server/Client/Desktop types and `pnpm test:architecture`. These tests are source
fixtures, not live provider, installed-peer or disconnected-PC acceptance
evidence. `bootstrap.ts` now constructs `CloudProjectSync` (consents, encrypted grant
store, registry discovery, file observer and restore authority) whenever
`LYRE_CLOUD_CHECKPOINT_CONTROL_URL` is configured, so a real host advertises
`cloudProjectSync` and starts/ closes the engine with the daemon. The control grants are
still not deployed to the Fly origin and no mixed-version installed pair has been
exercised.
