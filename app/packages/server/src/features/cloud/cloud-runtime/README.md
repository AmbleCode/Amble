# Cloud development runtime

This module composes the existing host on an explicitly configured cloud VM.
It does not create a provider, install dependencies, run imported code, or
activate on a normal local daemon.

`createCloudRuntimeAssembly` accepts a configuration, host identity, project and
workspace registries, admission gate, and narrow workload, stop, flush, directory
offer and invitation ports. Bootstrap owns these adapters and disposal.
Construction starts no timers; `start()` starts the outbound reporting loop;
`close()` aborts and drains its requests and selected-file checkpoint owner.

Set all three operator-provided environment variables to activate the VM:

- `AMBLE_CLOUD_COMPUTER_ID`
- `AMBLE_CLOUD_RUNTIME_URL`: fixed HTTPS `/v1/cloud-runtime/:id/heartbeat`
- `AMBLE_CLOUD_RUNTIME_TOKEN`: VM-scoped capability, never an account/provider token

Bootstrap responses use `CloudRuntimeBootstrapSchema`, including mandatory
`limits: {runDeadlineAt: string | null, newWorkAllowed: boolean}`. Bootstrap authority refreshes every
15 seconds; stale limits or an expired deadline block new work. Existing reads,
navigation, cancellation and revocation retain their owners. New provider
sessions, foreground turns, steering, replacement runs and host background
terminal/script starts are fenced. Session and preview admission share the
quiesce drain; terminal creation holds that drain through asynchronous spawn.

The reporter counts real pending/running agents, live terminal processes,
script processes and private web/native/rendered preview leases. It separates
script terminals from general terminals. A pending provider approval is parked,
not active work, so it does not hold the VM open (ADR-0086). Unknown workload
prevents safe stop.
Successful quiesce drains requests, optionally stops explicitly confirmed work,
flushes canonical host persistence and the final selected checkpoint, then stays
fenced until the VM reboots. Failed quiesce reopens admission. Its bounded durable
command journal replays the same stop ID's outcome without repeated side
effects. An uncertain fence produces no false failure acknowledgement.
Connection invitations are minted only for an explicit connection command;
expired or orphaned invitation codes are retired without rewriting a success
that control may already have accepted before losing its reply.

Every heartbeat includes the actual Linux VM boot UUID. Quiesce commands and
results carry that boot identity; their physical command IDs belong to the
durable stop intent and that boot. A daemon restart on the same boot restores
the committed fence before admitting work. A new boot retains old immutable
outcomes for audit, suppresses their delivery and leaves the new gate open.
Control must observe a new verified boot and issue its own current-boot fence;
an earlier boot's successful ACK cannot stop newly admitted work. Non-Linux
unit fixtures inject boot identity; production discovery reads the bounded
Linux `/proc/sys/kernel/random/boot_id` file.

The control-owned `newWorkAllowed` policy is applied before initial admission.
Pending stop/delete, stopped/deleting/deleted/unknown/failed states or missing
authority deny new work without changing heartbeat health or reads. This also
protects a freshly rebooted VM during the unavoidable gap between a provider's
final authorization check and its stop API request. The provider operation is
not claimed to be atomic with a physical reboot.

The workspace owner imports only the explicitly approved departure path set.
Files pass through the existing project filesystem gateway. A pristine matching
Git HEAD permits reviewed local edits over a clean clone; independent VM edits
conflict. Baseline bytes must match actual HEAD blob identities even when
Git's assume-unchanged flag hides edits; clean Git state is checked again after
baseline capture, and file revision fences protect subsequent writes.
A durable baseline journal lets interrupted application resume while
rejecting later file changes. A completed clone can be verified and registered
after a registry-write interruption, without cloning over an existing directory.
Mirror captures run only when work is idle and deduplicate by file/Git signature;
quiesce forces one final capture. A newer reviewed departure with unchanged cloud
bytes is imported again and becomes the new mirror parent; independent cloud edits
still conflict instead of being replaced. Imported bytes are not published back
as a return, so a source's continuous chain keeps advancing until the cloud itself
changes. Healthy reporting requires actual bootstrap,
identity and checkpoint preparation. Authenticated no-family status permits an
empty workspace; denied or revoked families never become empty success.

Automatic cloud capture cannot expand the departure path set. New cloud files
need an account-authenticated review operation that is not implemented here.
Later departure replacement preserves cloud work instead of overwriting it. Only
selected project bytes and Git metadata migrate: no OS processes, environment,
provider credentials, dependencies, fake agent state or fabricated history.
Persistent VM storage retains this host's canonical agent history separately.

Source-PC checkpoint RPC configuration is independent:
`AMBLE_CLOUD_CHECKPOINT_CONTROL_URL` is the fixed HTTPS broker **origin**.
The renderer supplies only a transient scoped binding capability through its
existing encrypted host session. Without this setting, source checkpoint RPC
is unavailable. The source private store is `<host-home>/cloud-checkpoints`;
VM state and its private store are `<host-home>/cloud-runtime`.

Validation inputs are `admission.test.ts`, `reporter.test.ts`,
`workspace.test.ts`, `assembly.test.ts`, `agent-admission.test.ts` and
`control-wire.test.ts`. The wire fixture composes the actual runtime assembly,
durable registry and workspace lifecycle service, with provider execution and
relay identity proof injected. It covers quiesced/unhealthy ACK delivery, a lost
durable ACK followed by a new VM boot, and lost connection replies followed by
expiry or daemon restart.
It also pauses provider stop after its final authorization, reboots the runtime,
and verifies that the production bootstrap policy denies new work while keeping
the new boot observable for quiesce and recovery.
Run `pnpm --dir app/packages/server exec vitest run src/features/cloud/cloud-runtime
--maxWorkers=1` under the coordinator's Windows FIFO reservation. Related
checkpoint, authorization/Developer, filesystem, AgentManager, private preview
and bootstrap suites, shared build, types and architecture checks are affected.
Tests are source fixtures; live VM/image, backup, installed-peer and
disconnected-PC acceptance remain separate validation.

## Outbound policy `open`

`AMBLE_CLOUD_EGRESS={"level":"open"}` lets the computer user reach any public address, and rejects
mail submission ports (25, 465, 587, 2465, 2525, 2587), telnet and Windows file-sharing ports
(23, 135, 137, 139, 445), private and carrier-grade NAT ranges, link-local addresses including cloud
metadata, and the provider's private network. It also caps what the computer user sends: 4 MB per
second, 100 new connections per second, 30 new SSH connections per minute, 10 ICMP packets per
second (each with a burst), and UDP only to ports 53, 123 and 443. `OPEN_RATE_LIMITS` holds the
numbers. Provider-internal
DNS zones answer NXDOMAIN. It is enforced like the other levels: nftables rules for uid 1000, loaded
as root before the daemon starts, and a failed step stops the boot.

Which account gets which level is the control service's decision. An image that predates this level
refuses to start with it, so the image must be rolled out before the level is selected.

`egress-kernel.test.ts` loads the rules into a real kernel and opens connections in both directions.
It runs where Linux, `nft`, `ip` and passwordless sudo are available and is skipped elsewhere.
