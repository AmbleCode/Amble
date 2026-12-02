# Cloud build uploads

Import `index.ts`. This is the first v0.1.7 source increment for hosting completed
server-backed apps. It is not connected to a client RPC or a deployed service yet.
The existing local-publish owner supplies checked release bytes through
`withBuildRelease`; cloud upload never starts a build, runs a local command, or
receives a filesystem path. Server releases export their original captured files,
not runtime-created data. Reading a changed file fails closed.

`createCloudBuildService` takes the build reader, a transport bound to one cloud
account and preview domain, and live project/account publishing authorization.
Review binds account, workspace, app, exact release/file hashes, the fixed Node
entrypoint/arguments, optional dedicated TLS PostgreSQL database and visibility.
Reviews expire after ten minutes and are consumed once. Opening or reviewing a
build sends no cloud request. Public activation requires its own explicit
confirmation; staging always remains private.

Uploads hold a local release retention lease, verify each file's size and hash,
deny credential/database paths and high-confidence embedded credential signatures,
and transfer one file at a time. This scanner cannot prove that arbitrary generated
code contains no secrets. Application secrets belong in the cloud service's secret
owner, never the manifest or runtime arguments. Limits are 2,048 files, 16 MiB per
file, 128 MiB per build and four simultaneous uploads.

Authorization is rechecked around source reads and network operations. Account
changes invalidate a review. Activation failures with an uncertain result retain
the request ID for inspection rather than replaying the upload. Known activation
followed by withdrawn authority or source scope is compensated by revocation;
failed compensation reports an unknown result. Ordinary failed transfers discard
only private staging. Disposal cancels transfers without deleting published apps.

Attempts/reviews are currently bounded in-memory state. Durable recovery through
host restart, provider implementation, account admission, client feature negotiation,
the upload screen and live hosting acceptance remain required before shipping.
The HTTPS integration is `integrations/amble-cloud-builds/index.ts`; the isolated
execution owner is `features/cloud/cloud-build-runtime/index.ts`. Neither module confers
deployment authority or proves a provider enforced the declared policies.

Tests use injected transports and real checked-build reads in local-publish tests.
See the [implementation record](../../../../../../docs/implementation/cloud-build-hosting-v017-20261004.md).
