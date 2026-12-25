# In-app safety reports

October 16 replacement-source update: production phone builds expose reporting;
Desktop defaults to available unless its explicit operator flag disables it. The
receiver and live account/session gates remain independent. Shared-app About now
offers Report this app; the form always shows support@lyrestudio.net, including
while signed out. Opening it sends nothing and preserves the editable report.
The migrated live receiver now advertises review-delete-v1.20261016 and 30 days,
with backup/replay-marker disclosure and a verified five-minute cleanup job.
Authenticated delivery/review and a rebuilt installed client still need acceptance.
See [the current remediation record](../../../../../../docs/implementation/app-review-remediation-20261016.md).
The October 9/11 descriptions below are historical checkpoints, superseded only
within this authorized remediation; they do not describe the pending binary's flags.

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
deployed-service acceptance remains separate from source changes. At the October 9
checkpoint, zero retention was rejected, resolve only marked reviewed and expiry
prune was manual. Disabling does not erase historical rows or backups.

October 11 source proposal: the owner selected deletion on review and a maximum
age for unreviewed reports. `safety-report-retention.sql`, applied after the original
schema, deletes the report row and content hash on resolve. A separate private
hash of the random request ID plus admission/expiry timestamps prevents recreation
by an old retry and preserves quotas; it expires at the original deadline and
cascades with the Auth account. It contains no report text, contact, content hash,
policy or receipt ID. The service accepts explicit retention from 1 to 30 days
and checks the migrated database capability before reading public report content
or returning its versioned `review-delete-v1.*` policy. Existing opaque policy
and receipt wire shapes remain unchanged. Legacy policy text remains truthful.

Reviewer authentication still precedes parsing/dispatch. Historical reviewer cleanup
works while public reporting is off and without a new submission policy. The optional
`safety-report-retention-cron.sql` schedules database-only pruning every five minutes;
it does not enable reporting or install pg_cron. Expired reports are unavailable
immediately; physical storage cleanup requires a successful prune and may lag expiry.
The isolated scheduler fixture checks its SQL contract, not hosted timer execution.
Applying the migration removes previously reviewed content and caps historical
unreviewed expiry, so deployment requires the operator's inventory/review first.
Backups, logs, exports, monitoring, historical cleanup and real scheduled execution
remain acceptance gates. See the [backlog execution record](../../../../../../docs/implementation/v018-backlog-20261011.md).

Retention map: the response report button remains in its
existing owner but renders no entry while off; a directly mounted form is also
hidden without creating a transport. Other Settings/response content, navigation,
draft lifecycle, account/token custody and retry IDs keep their existing owners.
Enabled fixtures verify the dormant review, send, receipt and draft paths.

The public `index.ts` exports `ResponseReportButton` for completed AI responses and
`SafetyReportButton` for Shared-app About. Chat replies show the report control only in the
iOS and Android apps (`response-report-button.native.tsx`), where Google Play requires it;
desktop and web replies have none. Settings → About no longer has a "Report a safety concern" section. The response footer supplies its
existing response collector: only `assistant_message` text from that response,
excluding tool results, user messages and unrelated turns. Nothing is submitted
when the button opens. The editable form limits the excerpt to 8,000 characters,
explanation to 2,000 and optional email to 254, with a total 16 KiB UTF-8 request
limit. It accepts no files, media, host paths, project IDs or automatic histories.

The user reviews the configured recipient/retention policy, checks consent and
chooses **Send report**. A receipt appears only after the receiver confirms durable
storage. Failure preserves the draft without background retries; unchanged explicit
retries reuse the same request identifier. Editing the draft creates a new identifier.
The display receipt grants no lookup or account authority. It does not claim that a
review is complete or promise a response time. Reports go separately to the receiver;
they are not part of encrypted phone-to-computer project traffic.

`controller.ts` owns bounded draft submission and retry identity. Form state lives
above the adaptive sheet's conditional children, so edited fields and retry identity
survive closing/reopening that sheet without global persistence. Each effect lifetime
constructs and disposes its own sender, including React StrictMode replay; stale
responses cannot update the replacement lifetime. `transport.ts` uses
only the narrow desktop bridge; no account token enters the renderer. The native
transport uses the public account feature's existing session/token owner and locked
Expo HTTP implementation. The native generation is checked before and after obtaining
the existing token. A changed account generation invalidates policy review and late
responses. Unmount aborts native HTTP; deadlines/disposal race pending body reads and
cancel the reader even when its source cancellation hangs. Missing authentication exposes the existing
in-app account flow while retaining the failed draft. This creates no host/project
permission and does not require an account for local development.

The receiver is the separately configured Supabase `amble-safety-reports` function.
It remains unavailable unless enablement, policy version, retention days, backup notice
and a private reviewer secret are explicitly configured. Reports go to the Amble Safety
Reviewer, contact support@lyrestudio.net (ADR-0403). The app asks the receiver for that
role name; apps released earlier receive the recipient they were built to accept. Source configuration is not evidence of
a deployed or monitored service. Report content is deleted with its Auth account or by
the configured expiry/prune path; no extra account-deletion retention exception exists.

Local evidence: 12 controller/native transport/form cases; two Chromium cases at
320/1024px in both product themes covering review, failure and receipt; existing 17
response-strategy cases; an additional actual adaptive web-sheet case proves edited
draft/retry preservation after child unmount and reopen. These use injected sessions, mock transport and RN-web layout,
not a signed phone app, OS keychain, live sign-in, deployed receipt or reviewer delivery.
The backend's actual isolated PostgreSQL assertions and main-process tests have their
own evidence. Operational enablement, scheduled pruning, backups, reviewer access and
benign end-to-end delivery require separate verification before release claims.
