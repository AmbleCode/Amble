# Amble cloud build transport

Import `index.ts`. `createAmbleCloudBuildTransport` implements the host cloud-build
feature's injected transport. It is a source adapter for a planned HTTPS control
API. There is no default service address, credential discovery, provisioning,
background polling, automatic retry or deployed-service acceptance in this module.

The composition owner supplies a trusted canonical HTTPS `controlOrigin`, a
separate `previewDomain`, the exact `accountId`, a credential callback bound to that
account and a live account-authorization check. Project files and API replies
cannot configure these values. Credentials stay on the control origin; preview
origins are never fetched by this adapter. Account authorization must throw the
feature's fixed `CloudBuildError(SCOPE_DENIED)` on withdrawal. It checks account
authority separately from project publishing authority so deployment revocation
can still clean up after a project grant is withdrawn.

Each operation has one deadline, including credential retrieval and response
consumption. Responses are bounded to 64 KiB and redirects are denied. A caller
abort before sending has no network effect. A sent activation or revocation that
cannot be confirmed produces `RESULT_UNKNOWN`; its request ID remains the recovery
key. No error contains a provider body, credential, transport cause or local path.

## Planned control API contract

All paths below are relative to `/v1/cloud-builds` on the control origin. The API
authenticates the bearer account before parsing or dispatching project payloads.
Every upload, deployment and request ID must belong to that authenticated account
and its exact app; identifiers and manifest `projectKey` are never credentials.
It must deny account/project mismatches on both writes and reads.

| Operation         | Request                                                                          | Expected response                                                                         |
| ----------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Stage             | `POST uploads`: `{ requestId, manifest, manifestSha256, visibility: "private" }` | `201` JSON `{ uploadId }`                                                                 |
| File upload       | `PUT uploads/:uploadId/files/:fileIndex`: raw bytes; `x-content-sha256`          | `204`                                                                                     |
| Activate          | `POST uploads/:uploadId/activate`: `{ requestId, manifestSha256, visibility }`   | `200` deployment JSON                                                                     |
| Inspect           | `GET deployments/by-request/:requestId`                                          | `200` deployment JSON, or `404` when the authenticated account has no recorded activation |
| Discard staging   | `DELETE uploads/:uploadId`                                                       | `204`                                                                                     |
| Revoke deployment | `DELETE deployments/:deploymentId`: `{ requestId }`                              | `204`                                                                                     |

The API must recompute the canonical manifest digest, enforce reviewed file count,
order, size and hash, and verify every uploaded file before activation. File upload
URLs are constructed locally from a 32-character lowercase hex upload ID and
bounded integer index; API replies cannot redirect uploads to object-storage URLs.
Staging is private regardless of the later reviewed visibility. Activation must
atomically bind the exact staged manifest digest and explicit private/public
choice. Reusing a UUID request ID with another account, app, manifest or visibility
must fail rather than create another deployment or switch access.

Deployment JSON has exactly `deploymentId`, `releaseId`, `manifestSha256`,
`visibility`, `previewUrl` and `status`. IDs are lowercase 32-character hex for
deployments and UUIDs for releases. A preview URL must be exactly
`https://<deploymentId>.<previewDomain>/`. `uploaded` means receipt only;
`available` must be reported only after the cloud runtime and health check succeed.
Private app access, invitations and revocation are enforced by the cloud service,
not by knowledge of this URL. Revocation must end existing HTTP/WebSocket access;
discarding a staging upload never claims to undo an uncertain activation.

Server manifests declare a checked Node entrypoint and arguments, and optional
PostgreSQL with app isolation and TLS. Database credentials and user database
contents are excluded from upload manifests. The service owns runtime isolation,
private ingress, tenant-specific database credentials, durable app database
lifetime, encryption, metering and deletion policy. Manifest fields and this
adapter do not establish those operational guarantees.

## Verification

`transport.test.ts` exercises the adapter with injected fetch/credential fixtures:
exact endpoints and visibility; manifest and byte tampering denials; account
withdrawal and credential swaps; hostile receipt origins; redirects; byte bounds;
cancellation, timeouts, late fetch disposal and redacted unknown outcomes. It makes
no provider requests. Deployed-service, restart, database and desktop-off private
preview acceptance remain separate required checks.
