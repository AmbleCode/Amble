# Cloud server build runtime

Import `index.ts`. This provider-independent controller stages already uploaded,
sealed Node server builds. It is an unactivated v0.1.7 implementation boundary;
there is no configured cloud provider, real container execution, provisioning,
gateway, database or shipping cloud-hosting claim in this module.

`createCloudBuildRuntimeController` receives infrastructure drivers, a trusted
preview domain and a synchronous live authorization callback. The authenticated
control plane supplies account/project/app scope separately from the request body.
Deploy admission happens before validation. Drivers receive an abort signal and
a live authorization callback to recheck at their own commit boundaries.

The request selects a fixed Node runtime and safe relative JS entrypoint/argv.
It cannot select a shell, host executable, image, network, container, database
credential, public port or URL. Input is snapshotted before awaits. The original
request ID, scope, release, artifact digest and complete approval bind retries;
changing an existing release's artifact, runtime or privacy policy is denied.
Read-only artifact verification precedes database provisioning and verifies the
sealed upload's scope, hash and approved runtime manifest. The container driver
must also verify the archive digest, entries, entrypoint and bounded extraction.

Private access is the default. Public access requires `confirmPublic: true` and
separate live public-publication authority. Every deployment has a scope-bound
32-hex identity and an exact HTTPS origin under the configured preview domain.
The gateway must be separate from the control/auth origin, enforce exact-app
invitation authorization on every private HTTP/WebSocket request, strip Amble
credentials before upstream delivery and immediately terminate revoked sessions.
Public viewing grants no control-plane authority. TLS includes upload,
gateway-to-runtime and database transport; this controller declares requirements,
while driver acceptance must prove their enforcement.

An explicit PostgreSQL selection provisions one durable dedicated database per
app. New releases reuse it. Database handles and opaque credential references
remain server-side; deployment receipts carry no credentials. The driver must
enforce TLS, encryption at rest and no public database port. No lifecycle method
deletes a database or invokes a migration. App code can mutate its own database
during startup, so preserving an old container does not prove data or schema
rollback. Production activation needs a reviewed migration, backup and restore
strategy. This first runtime permits database-only outbound traffic; external
API access requires a separately reviewed egress policy.

Isolation requires every driver policy acknowledgment: non-root fixed Node,
read-only root, no privileges, host mounts or Docker socket, unique isolated
network, gateway-only ingress and bounded CPU, memory, processes and writable
storage. Candidate identities are reserved synchronously before health awaits.
These acknowledgments are contract assertions, not evidence of a real sandbox.

Health succeeds before atomic gateway promotion. Failed staging/health retains
previous releases and persistent data. Uncertain stage or gateway outcomes stay
`unknown` and never expose an unverified URL. `reconcile` uses read-only scoped
container lookup and gateway inspection without reprovisioning; compute is only
removed after proving the exact candidate has no route. `retire` explicitly
revokes that deployment and its sessions before removing owned compute/network.
Drivers must restore its prior active release when revoking a staged promotion.
`dispose` cancels and waits for pending work; committed and unknown deployments
and databases survive controller lifetimes. Repeated requests do not create
duplicate infrastructure. Drivers must persist ownership/idempotency and reconcile
records across service restarts; this controller's bounded records are in memory.
It permits four concurrent operations and retains at most 128 deployment records.
Only an exactly matching, known uncommitted attempt with confirmed cleanup may
retry; unknown and committed deployments require recovery or explicit retirement.

`controller.test.ts` uses local fake drivers to check ordering, private/public
admission, isolation denial, database persistence, replay, concurrent identities,
revocation, recovery and disposal. Real provider, malicious-container, encrypted
network/database, private/public gateway and durable restart acceptance remain
required before enabling this feature in a release.
