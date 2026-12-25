# Safety-reporting main boundary

2026-10-09 owner decision: reporting stays OFF in v0.1.7. The single operator flag
is `AMBLE_SAFETY_REPORTS_ENABLED`; only exact `true` enables the dormant path.
Client builds serialize it into `extra.ambleSafetyReportsEnabled` (missing or
non-boolean values deny); desktop main independently checks the flag on every
IPC request and after authorization. EAS profiles explicitly set false. Public
account config cannot enable reporting. No daemon/provider setup is triggered.

Review expires after 30 seconds. Every submission/retry also reconfirms an
uncached policy before transmitting report content. Failure, account changes,
disposal, expired review or changed policy deny without sending the body. A
cached enabled policy never authorizes submission by itself. The receiver's
existing server guard and SQL are unchanged: zero retention is rejected, resolve
marks reviewed, and expiry prune is manual. See the corrected privacy operations
runbook for prerequisites; disabling does not erase historical rows or backups.

Since 0.2.6 this bridge serves Shared-app About only; desktop chat replies have no
report button.

Retention map: About reporting section and response report button remain in their
existing owners but render no entry while off; a directly mounted form is also
hidden without creating a transport. Other Settings/response content, navigation,
draft lifecycle, account/token custody and retry IDs keep their existing owners.
Enabled fixtures verify the dormant review, send, receipt and draft paths.

`index.ts` exports `registerSafetyReportingIpc`. The existing account mount supplies
its trusted application-main-frame predicate, current public identity/generation,
main-only authorization callback and validated public Supabase configuration. No
second account controller, refresh timer, renderer token or host permission is added.
The mount registers `amble:safety-reporting:request` and returns `close()` for shutdown.
Unconfigured/invalid receiver configuration leaves this feature unavailable.

The trust predicate runs before parsing the strict shared request. The controller
requires policy review for the same account generation before an explicit submission,
and rejects responses that arrive after account change or disposal. Its review snapshot
contains no access token. The private provider implementation is exported through
`integrations/supabase/index.ts`; it permits only the configured hosted project's
`amble-safety-reports` endpoint, bounded request/response bodies, refused redirects,
15-second cancellation and code-only errors. Terminal paths abort HTTP and its reader.
Pending body reads race deadline/disposal, including a source whose cancellation never
finishes; they do not depend on fetch's signal alone to settle.

The receiver validates a live session before reading report content, persists only
explicitly selected and consented text, and returns a display-only receipt after SQL
commit. It stores hashes of retry IDs and content for deduplication. Reviewer retrieval
uses a separate server-only secret and a bounded pending queue; receipts grant no read
capability. Configured expiry pruning and Auth-account cascade remove report content.
See the app feature README and `supabase/safety-reports.sql` for source boundaries.

Enablement requires explicit operator policy version, retention days, backup notice,
reviewer secret and existing server credentials. There is no retention default,
deployment, scheduler or monitored-service claim. Reports go to the Amble Safety
Reviewer, support@lyrestudio.net (ADR-0403); the UI promises only a durable receipt.

Seven controller/provider cases pass locally; the existing account mount owns its
trusted-frame composition regression. Backend service tests and isolated PostgreSQL
checks cover actual receipt persistence, denial, quota, pending queue progression and
pruning. They do not establish deployed Supabase RLS/credentials, real two-connection
concurrency, live account/report operations, scheduled pruning or reviewer delivery.
