# Diagnostic code reference

The optional watch companion uses local iPhone/watch codes, without changing host
RPCs or the shared protocol:

| Code | Recovery |
| --- | --- |
| `WATCH_INVALID_REQUEST` | Review the note length and update both apps if versions differ. |
| `WATCH_TARGET_UNAVAILABLE` | Refresh the agent list; connection or project authority changed. |
| `WATCH_CONSENT_REQUIRED` | Review the consent request on the iPhone (legacy; managed Amble AI consent no longer exists). |
| `WATCH_BUSY` | Wait for the pending note. |
| `WATCH_LIMIT_REACHED` | Continue in the iPhone app. |
| `WATCH_DELIVERY_UNKNOWN` | Check the conversation before sending again; retain the draft. |
| `WATCH_PHONE_UNAVAILABLE` | Open Amble on the paired iPhone and reconnect. |
| `WATCH_BUILD_CONFIGURATION` | Check the optional native target and companion bundle configuration. |

See [watchOS development and acceptance](../app/docs/watchos.md).
Experimental adaptive workflows use fixed, content-free diagnostics:

- `HARNESS_EXPERIMENT_DENIED`: Owner, project, runtime or current-turn authority changed.
- `HARNESS_EXPERIMENT_CONFLICT`: another test harness owns the project's consent; turn it off from its originating connection and refresh before selecting a harness. A legacy client cannot replace an active Harness² selection.
- `HARNESS_EXPERIMENT_UNAVAILABLE`: consent storage or the optional host capability is unavailable; refresh before retrying an uncertain setting.
- `HARNESS_EXPERIMENT_SCOPE_MISMATCH`: a reply belongs to a different project or has an invalid snapshot; refresh the selected project.
- `HARNESS_BASELINE_RETAINED`: no proposal improved the independent retention checks.
- `HARNESS_CONSENT_OR_TURN_ENDED`: experimental work stopped; continue through the usual workflow if access remains available.
- `HARNESS_NO_ELIGIBLE_EVIDENCE`: this turn had no qualifying source layout opportunity.
- `HARNESS_NON_SOURCE_OPERATION`: this turn used an operation outside the read-only experiment.
- `HARNESS_PROPOSER_FAILED`: an extra proposal failed; the baseline is retained.
- `HARNESS_SOURCE_LAYOUT_SELECTED`: source/term retention improved; answer quality was not measured.
- `HARNESS_TURN_FAILED`: the owning experimental turn failed.

The host exposes only a bounded enum/counter report. These codes do not authorize
inference, identify project files or imply a task-quality gain. See
[experimental adaptive workflows](../app/packages/server/src/features/providers/harness-experiments/README.md).

**Deprecated (2026-11-17):** managed Amble AI was removed (ADR-0148). The codes below are
kept, inert, so an older app or host that still sends them parses (`COMPAT(ambleAiRemoved)`,
removal after 2027-06-30). A current host never emits them and no current screen explains them.
A code once published is not reused.

Managed Amble AI screening used content-free diagnostic codes. Screening was off
unless the person explicitly allows it; when allowed it is advisory by default,
so these codes are logged rather than failing the turn unless strict screening is
enabled on that host.

- `MANAGED_AI_SCREENING_CONSENT_REQUIRED`: review the current host's screening disclosure and allow it for your identity before retrying.
- `MANAGED_AI_SCREENING_UNAVAILABLE`: screening, consent storage, a missing screening scope or its budget could not be verified; the turn continues in advisory mode.
- `MANAGED_AI_SCREENING_UNSUPPORTED`: images, oversized text or incomplete output cannot be screened by this increment; the turn continues in advisory mode.
- `MANAGED_AI_SCREENING_BLOCKED`: screening refused the content; the turn continues in advisory mode unless strict screening is enabled.

`MANAGED_AI_EXECUTION_ATTRIBUTION_REQUIRED` identifies missing or changed
authenticated attribution for managed delegation or scheduled work. It is not a
screening-consent request; sign in again or recreate the schedule with a current
authenticated origin.

File uploads use fixed, content-free codes. These limits describe file transfer,
independently of the smaller model-image decoding boundary:

- `FILE_UPLOAD_TOO_LARGE`: select a file no larger than 1 GiB.
- `FILE_UPLOAD_INVALID`: the requested upload chunk or file range is invalid.
- `FILE_UPLOAD_CHANGED`: the source changed while reading; select it again.
- `FILE_UPLOAD_STALLED`: the connection closed or its send buffer stopped draining;
  reconnect and retry the attachment.

Cross-computer file delivery uses fixed, content-free codes:

- `FILE_TRANSFER_DENIED`: the receiving owner has not allowed Files from connected
  computers for this caller, or the transfer authority changed.
- `FILE_TRANSFER_NOT_FOUND`: the completed upload is unavailable or was already committed.
- `FILE_TRANSFER_INTEGRITY_FAILED`: the received size or digest did not match; the
  destination was not written.
- `FILE_TRANSFER_DOWNLOADS_UNAVAILABLE`: the receiving account has no usable Downloads folder.
- `FILE_TRANSFER_FAILED`: the local move failed; inspect the receiving computer before retrying.

The source tool also reports `CROSS_HOST_FILE_TRANSFER_UNSUPPORTED`,
`CROSS_HOST_FILE_TRANSFER_DENIED`, `CROSS_HOST_FILE_CHANGED`,
`CROSS_HOST_FILE_TRANSFER_INVALID`, `CROSS_HOST_FILE_TRANSFER_UNAVAILABLE` and
`CROSS_HOST_FILE_TRANSFER_FAILED`. These preserve the existing cross-host
target identity and never include file contents or host paths in logs.

Goal workflow controls use fixed codes from `AGENT_GOAL_DIAGNOSTIC_CODES`:

- `AGENT_GOAL_CHANGED`: the admitted goal identity or workflow changed; inspect it before retrying.
- `AGENT_GOAL_UNAVAILABLE`: current native goal state cannot be verified.
- `AGENT_GOAL_MODE_UNSUPPORTED`: this computer needs an update for workflow changes.
- `AGENT_GOAL_MODE_BUSY`: finish the current turn before switching to Plan.
- `AGENT_GOAL_MODE_FAILED`: the change failed or has an unknown result; review current state before retrying.
- `AGENT_GOAL_NEXT_REQUEST_REQUIRED`: send a request in the selected execution mode before automatic Resume; Plan remains paused.
- `AGENT_GOAL_STEER_UNAVAILABLE`: this turn could not receive workflow guidance; retain the conversation and inspect before continuing.

Automatic context handoff uses fixed, content-free diagnostic codes:

- `CONTEXT_HANDOFF_CANCELED`: canceled, disabled, replaced input or retired lifecycle; original work is retained.
- `CONTEXT_HANDOFF_DENIED`: current project, workspace, filesystem location or creator grant does not permit continuation.
- `CONTEXT_HANDOFF_SUMMARY_INVALID`: the provider did not produce one bounded marked handoff.
- `CONTEXT_HANDOFF_FAILED`: handoff preparation/creation failed or needs review after restart; check linked agents before retrying manually.
- `CONTEXT_HANDOFF_CONTINUATION_FAILED`: the fresh agent could not start/finish its ordinary provider run; its normal lifecycle exposes recovery.
- `CONTEXT_HANDOFF_SETTING_FAILED`: the host did not save the opt-in; reconnect and retry.
- `CONTEXT_HANDOFF_CANCEL_FAILED`: cancellation metadata was not saved; ordinary Stop remains available.

Logs carry only a fixed code and agent ID, never summary text, native handles,
paths or raw provider errors. Source/test readiness is tracked in the
[implementation record](implementation/automatic-context-handoff-20261005.md).

Claude cross-account continuation uses `CLAUDE_ACCOUNT_CONTINUATION_UNAVAILABLE`
for missing/denied native history or unsupported resume. `CLAUDE_ACCOUNT_TURN_FAILED`
reports a sanitized native account quota/authentication failure while retaining the
existing manager's failover reason. Native paths, stderr and credentials are omitted.
`CLAUDE_ACCOUNT_FORK_FAILED` preserves the saved conversation when its checked native
fork/rewind cannot complete.

Look up any diagnostic code here. Each name spells out `AREA_SUBJECT_CONDITION`, so you
can tell what failed and whether the fault is Amble or the user's own project. The
convention, attribution rules and legacy-code successors are in [error and diagnostic
codes](error-codes.md).

## Find your code

- **Fastest:** press <kbd>Ctrl</kbd>+<kbd>F</kbd> (or <kbd>Cmd</kbd>+<kbd>F</kbd>) and type the code — every code appears in the alphabetical index below and in its category section.
- **By category:** jump to [ACCOUNT](#account), [BILLING](#billing), [OWNER](#owner), [PAIRING](#pairing), [PREVIEW](#preview), [PROJECT](#project), [IMAGE](#image), [STORE](#store), [UPDATE](#update), [WAKE](#wake), and the rest listed under [Categories](#categories).
- **In a log or ticket:** the code is the first uppercase token; copy it and search this page.

## Index (alphabetical)

| Code | Category | Legacy successor |
| --- | --- | --- |
| `ACCOUNT_ACCESS_BUSY` | [ACCOUNT](#account) | — |
| `ACCOUNT_ACCESS_PROOF_INVALID` | [ACCOUNT](#account) | — |
| `ACCOUNT_ACCESS_REQUEST_INVALID` | [ACCOUNT](#account) | — |
| `ACCOUNT_ACCESS_SETUP_REQUIRED` | [ACCOUNT](#account) | — |
| `ACCOUNT_ACCESS_UNAVAILABLE` | [ACCOUNT](#account) | — |
| `ACCOUNT_AUTH_FAILED` | [ACCOUNT](#account) | — |
| `ACCOUNT_AUTH_REQUIRED` | [ACCOUNT](#account) | — |
| `ACCOUNT_CLIENT_LIMIT` | [ACCOUNT](#account) | — |
| `ACCOUNT_CODE_INVALID` | [ACCOUNT](#account) | — |
| `ACCOUNT_DELETION_ALREADY_REQUESTED` | [ACCOUNT](#account) | — |
| `ACCOUNT_DELETION_BILLING_PENDING` | [ACCOUNT](#account) | — |
| `ACCOUNT_DELETION_BUSY` | [ACCOUNT](#account) | — |
| `ACCOUNT_DELETION_RECEIPT_INVALID` | [ACCOUNT](#account) | — |
| `ACCOUNT_DELETION_REQUEST_INVALID` | [ACCOUNT](#account) | — |
| `ACCOUNT_DELETION_RETRY_REQUIRED` | [ACCOUNT](#account) | — |
| `ACCOUNT_DELETION_REVIEW_REQUIRED` | [ACCOUNT](#account) | — |
| `ACCOUNT_DELETION_SETUP_REQUIRED` | [ACCOUNT](#account) | — |
| `ACCOUNT_EMAIL_INVALID` | [ACCOUNT](#account) | — |
| `ACCOUNT_PROVIDER_UNAVAILABLE` | [ACCOUNT](#account) | — |
| `ACCOUNT_REQUEST_FAILED` | [ACCOUNT](#account) | — |
| `ACCOUNT_REQUEST_INVALID` | [ACCOUNT](#account) | — |
| `ACCOUNT_RESPONSE_INVALID` | [ACCOUNT](#account) | — |
| `ACCOUNT_SERVER_CONFLICT` | [ACCOUNT](#account) | — |
| `ACCOUNT_SERVICE_UNAVAILABLE` | [ACCOUNT](#account) | — |
| `ACCOUNT_SETUP_REQUIRED` | [ACCOUNT](#account) | — |
| `ACCOUNT_STATUS_SUSPENDED` | [ACCOUNT](#account) | — |
| `ACCOUNT_STORAGE_UNAVAILABLE` | [ACCOUNT](#account) | — |
| `ACCOUNT_SUSPENDED` | [ACCOUNT](#account) | `ACCOUNT_STATUS_SUSPENDED` |
| `ACCOUNT_UNAVAILABLE` | [ACCOUNT](#account) | `ACCOUNT_SERVICE_UNAVAILABLE` |
| `AGENT_APPLY_FAILED` | [AGENT](#agent) | — |
| `AGENT_APPROVAL_REQUIRED` | [AGENT](#agent) | — |
| `AGENT_CONTEXT_CONSENT_REQUIRED` | [AGENT](#agent) | — |
| `AGENT_PLAN_INVALID` | [AGENT](#agent) | — |
| `AGENT_PLAN_NOT_FOUND` | [AGENT](#agent) | — |
| `AGENT_SCOPE_CHANGED` | [AGENT](#agent) | — |
| `BILLING_ALREADY_SUBSCRIBED` | [BILLING](#billing) | — |
| `BILLING_BUSY` | [BILLING](#billing) | `BILLING_OPERATION_BUSY` |
| `BILLING_DOWNGRADE_NOT_ALLOWED` | [BILLING](#billing) | — |
| `BILLING_MANAGE_EXISTING` | [BILLING](#billing) | — |
| `BILLING_OPERATION_BUSY` | [BILLING](#billing) | — |
| `BILLING_REQUEST_INVALID` | [BILLING](#billing) | — |
| `BILLING_SERVICE_UNAVAILABLE` | [BILLING](#billing) | — |
| `BILLING_SETUP_REQUIRED` | [BILLING](#billing) | — |
| `BILLING_SIGNATURE_INVALID` | [BILLING](#billing) | — |
| `BILLING_UNAVAILABLE` | [BILLING](#billing) | `BILLING_SERVICE_UNAVAILABLE` |
| `BUILD_FAILED` | [BUILD](#build) | `PROJECT_BUILD_FAILED` |
| `BUILD_TIMED_OUT` | [BUILD](#build) | — |
| `BUNDLE_HASH_MISMATCH` | [BUNDLE](#bundle) | — |
| `BUNDLE_ROLLED_BACK` | [BUNDLE](#bundle) | — |
| `BUNDLE_TOO_LARGE` | [BUNDLE](#bundle) | — |
| `CLOUD_DEMO_AUTH_REQUIRED` | [CLOUD](#cloud) | — |
| `CLOUD_DEMO_CONFLICT` | [CLOUD](#cloud) | — |
| `CLOUD_DEMO_CONNECTOR_DENIED` | [CLOUD](#cloud) | — |
| `CLOUD_DEMO_INVALID` | [CLOUD](#cloud) | — |
| `CLOUD_DEMO_NOT_FOUND` | [CLOUD](#cloud) | — |
| `CLOUD_DEMO_PREVIEW_DENIED` | [CLOUD](#cloud) | — |
| `CLOUD_DEMO_QUOTA_EXCEEDED` | [CLOUD](#cloud) | — |
| `CLOUD_DEMO_SECRET_REJECTED` | [CLOUD](#cloud) | — |
| `CLOUD_HOST_UNSUPPORTED` | [CLOUD](#cloud) | — |
| `CLOUD_SAVE_AUTH_REQUIRED` | [CLOUD](#cloud) | — |
| `CLOUD_SAVE_BLOCKED` | [CLOUD](#cloud) | — |
| `CLOUD_SAVE_CONFIRMATION_REQUIRED` | [CLOUD](#cloud) | — |
| `CLOUD_SAVE_CONFLICT` | [CLOUD](#cloud) | — |
| `CLOUD_SAVE_INVALID` | [CLOUD](#cloud) | — |
| `CLOUD_SAVE_UNAVAILABLE` | [CLOUD](#cloud) | — |
| `COMPAT_ASSET_MISSING` | [COMPAT](#compat) | — |
| `COMPAT_DEPENDENCIES_NOT_INSTALLED` | [COMPAT](#compat) | — |
| `COMPAT_ENTRY_MISSING` | [COMPAT](#compat) | — |
| `COMPAT_SDK_MISMATCH` | [COMPAT](#compat) | — |
| `COMPAT_UNSUPPORTED_NATIVE_MODULE` | [COMPAT](#compat) | — |
| `DIAGNOSTICS_EXPORT_FAILED` | [DIAGNOSTICS](#diagnostics) | — |
| `DIAGNOSTICS_REPORT_EXPIRED` | [DIAGNOSTICS](#diagnostics) | — |
| `E2EE_HANDSHAKE_TIMEOUT` | [E2EE](#e2ee) | — |
| `E2EE_PROTOCOL_ERROR` | [E2EE](#e2ee) | — |
| `E2EE_UPDATE_REQUIRED` | [E2EE](#e2ee) | — |
| `IMAGE_ATTACHMENT_CHECKER_FAILED` | [IMAGE](#image) | Checker access, launch, decoder, protocol, deadline or teardown failed. |
| `IMAGE_ATTACHMENT_CHECKER_MISSING` | [IMAGE](#image) | Required checker helper or worker file is missing; repair or update the host installation. |
| `IMAGE_ATTACHMENT_CLEANUP_FAILED` | [IMAGE](#image) | — |
| `IMAGE_ATTACHMENT_DESTINATION_UNAVAILABLE` | [IMAGE](#image) | — |
| `IMAGE_ATTACHMENT_INVALID` | [IMAGE](#image) | — |
| `IMAGE_ATTACHMENT_PREPARATION_FAILED` | [IMAGE](#image) | — |
| `IMAGE_ATTACHMENT_REVIEW_REQUIRED` | [IMAGE](#image) | — |
| `IMAGE_ATTACHMENT_REVIEW_STALE` | [IMAGE](#image) | — |
| `IMAGE_ATTACHMENT_REVIEW_UNAVAILABLE` | [IMAGE](#image) | — |
| `IMAGE_ATTACHMENT_STAGING_UNAVAILABLE` | [IMAGE](#image) | — |
| `IMAGE_ATTACHMENT_VALIDATION_CANCELED` | [IMAGE](#image) | — |
| `IMAGE_ATTACHMENT_VALIDATION_UNAVAILABLE` | [IMAGE](#image) | Legacy host validation unavailable. |
| `IMAGE_ATTACHMENT_VALIDATION_UNSUPPORTED` | [IMAGE](#image) | Host platform does not support image validation. |
| `LOCAL_APP_ACTION_DENIED` | [LOCAL](#local) | — |
| `LOCAL_APP_BACKUP_INVALID` | [LOCAL](#local) | — |
| `LOCAL_APP_CAPABILITY_UNAVAILABLE` | [LOCAL](#local) | — |
| `LOCAL_APP_CONFLICT` | [LOCAL](#local) | — |
| `LOCAL_APP_CURSOR_STALE` | [LOCAL](#local) | — |
| `LOCAL_APP_IMPORT_INVALID` | [LOCAL](#local) | — |
| `LOCAL_APP_INVALID` | [LOCAL](#local) | — |
| `LOCAL_APP_MEDIA_INVALID` | [LOCAL](#local) | — |
| `LOCAL_APP_NETWORK_UNAVAILABLE` | [LOCAL](#local) | — |
| `LOCAL_APP_PERMISSION_DENIED` | [LOCAL](#local) | — |
| `LOCAL_APP_PROVIDER_LIMIT` | [LOCAL](#local) | — |
| `LOCAL_APP_QUOTA` | [LOCAL](#local) | — |
| `LOCAL_APP_REVOKED` | [LOCAL](#local) | — |
| `LOCAL_APP_SCHEMA_UNSUPPORTED` | [LOCAL](#local) | — |
| `LOCAL_APP_STORAGE_FAILED` | [LOCAL](#local) | — |
| `LOCAL_APP_TRANSFER_EXPIRED` | [LOCAL](#local) | — |
| `LOCAL_APP_UNAUTHORIZED` | [LOCAL](#local) | — |
| `LOCAL_APP_UNAVAILABLE` | [LOCAL](#local) | — |
| `MANAGED_PROVIDER_CREDENTIAL_EXHAUSTED` | [PROVIDER](#provider) | — |
| `MANAGED_PROVIDER_CREDENTIAL_EXPIRED` | [PROVIDER](#provider) | — |
| `MANAGED_PROVIDER_CREDENTIAL_MISSING` | [PROVIDER](#provider) | — |
| `MANAGED_PROVIDER_NOT_ENTITLED` | [PROVIDER](#provider) | — |
| `MANAGED_PROVIDER_UNAVAILABLE` | [PROVIDER](#provider) | — |
| `MANIFEST_ID_CHANGED` | [MANIFEST](#manifest) | — |
| `MANIFEST_ID_DUPLICATE` | [MANIFEST](#manifest) | — |
| `MANIFEST_INVALID` | [MANIFEST](#manifest) | `PROJECT_MANIFEST_INVALID` |
| `MANIFEST_MISSING` | [MANIFEST](#manifest) | `PROJECT_MANIFEST_MISSING` |
| `MANIFEST_PATH_ESCAPE` | [MANIFEST](#manifest) | — |
| `MANIFEST_UNKNOWN_CAPABILITY` | [MANIFEST](#manifest) | — |
| `NET_CONNECTION_INTERRUPTED` | [NET](#net) | — |
| `NET_DESKTOP_OFFLINE` | [NET](#net) | — |
| `NET_DISCOVERY_BLOCKED` | [NET](#net) | — |
| `NET_PORT_UNAVAILABLE` | [NET](#net) | — |
| `NET_TLS_FINGERPRINT_MISMATCH` | [NET](#net) | — |
| `NOTIFICATION_SUPPORT_CHECK_FAILED` | [NOTIFICATION](#notification) | — |
| `OWNER_ACCESS_LIMIT` | [OWNER](#owner) | — |
| `OWNER_ACCESS_REVOKED` | [OWNER](#owner) | — |
| `OWNER_ADMISSION_DENIED` | [OWNER](#owner) | — |
| `OWNER_ADMISSION_UNAVAILABLE` | [OWNER](#owner) | — |
| `OWNER_APPROVAL_DENIED` | [OWNER](#owner) | — |
| `OWNER_APPROVAL_REQUIRED` | [OWNER](#owner) | — |
| `OWNER_APPROVAL_UNAVAILABLE` | [OWNER](#owner) | — |
| `OWNER_BUFFER_LIMIT` | [OWNER](#owner) | — |
| `OWNER_CLIENT_UPDATE_REQUIRED` | [OWNER](#owner) | — |
| `OWNER_CONNECTION_CLOSED` | [OWNER](#owner) | — |
| `OWNER_CONNECTION_DENIED_REPAIR_REQUIRED` | [OWNER](#owner) | — |
| `OWNER_CONNECTION_FAILED` | [OWNER](#owner) | — |
| `OWNER_CONNECTION_LIMIT` | [OWNER](#owner) | — |
| `OWNER_CONNECTION_UNAVAILABLE` | [OWNER](#owner) | — |
| `OWNER_CREDENTIAL_DENIED` | [OWNER](#owner) | — |
| `OWNER_ENROLLMENT_BUSY` | [OWNER](#owner) | — |
| `OWNER_ENROLLMENT_HOST_MISMATCH` | [OWNER](#owner) | — |
| `OWNER_ENROLLMENT_IN_PROGRESS` | [OWNER](#owner) | — |
| `OWNER_ENROLLMENT_UNSAVED_FILES` | [OWNER](#owner) | — |
| `OWNER_GRANT_DENIED` | [OWNER](#owner) | — |
| `OWNER_HOST_INVALID` | [OWNER](#owner) | — |
| `OWNER_HOST_LIMIT` | [OWNER](#owner) | — |
| `OWNER_HOST_UPDATE_REQUIRED` | [OWNER](#owner) | — |
| `OWNER_IDENTITY_DENIED` | [OWNER](#owner) | — |
| `OWNER_INVITATION_DENIED` | [OWNER](#owner) | — |
| `OWNER_LAN_DENIED` | [OWNER](#owner) | — |
| `OWNER_LAN_UNAVAILABLE` | [OWNER](#owner) | — |
| `OWNER_LOCAL_APPROVAL_REQUIRED` | [OWNER](#owner) | — |
| `OWNER_LOCAL_HOST_UNAVAILABLE` | [OWNER](#owner) | — |
| `OWNER_NATIVE_CLIENT_REQUIRED` | [OWNER](#owner) | — |
| `OWNER_PAIRING_RATE_LIMITED` | [OWNER](#owner) | — |
| `OWNER_PERMISSION_DENIED` | [OWNER](#owner) | — |
| `OWNER_PERMISSION_MISMATCH` | [OWNER](#owner) | — |
| `OWNER_PERMISSION_REVIEW_REQUIRED` | [OWNER](#owner) | — |
| `OWNER_RECORD_LIMIT` | [OWNER](#owner) | — |
| `OWNER_REPAIR_REQUIRED` | [OWNER](#owner) | — |
| `OWNER_REVOCATION_DENIED` | [OWNER](#owner) | — |
| `OWNER_SECURE_STORAGE_UNAVAILABLE` | [OWNER](#owner) | — |
| `OWNER_STORAGE_UNAVAILABLE` | [OWNER](#owner) | — |
| `OWNER_TRANSPORT_CLOSED` | [OWNER](#owner) | — |
| `OWNER_TRANSPORT_FAILED` | [OWNER](#owner) | — |
| `OWNER_TRANSPORT_UNAVAILABLE` | [OWNER](#owner) | — |
| `PAIRING_CODE_INVALID` | [PAIRING](#pairing) | — |
| `PAIRING_HOST_INVALID` | [PAIRING](#pairing) | — |
| `PAIRING_HOST_UNAVAILABLE` | [PAIRING](#pairing) | — |
| `PAIRING_IDENTITY_DENIED` | [PAIRING](#pairing) | — |
| `PAIRING_IDENTITY_REQUIRED` | [PAIRING](#pairing) | — |
| `PAIRING_IDENTITY_STORAGE_UNAVAILABLE` | [PAIRING](#pairing) | — |
| `PAIRING_LIMIT_REACHED` | [PAIRING](#pairing) | — |
| `PAIRING_REAPPROVAL_REQUIRED` | [PAIRING](#pairing) | — |
| `PAIRING_REQUEST_CANCELLED` | [PAIRING](#pairing) | — |
| `PAIRING_REQUEST_FAILED` | [PAIRING](#pairing) | — |
| `PAIRING_RUNTIME_UPDATE_REQUIRED` | [PAIRING](#pairing) | — |
| `PAIRING_STORAGE_REPAIR_REQUIRED` | [PAIRING](#pairing) | — |
| `PAIR_CODE_EXPIRED` | [PAIR](#pair) | — |
| `PAIR_DEVICE_HOST_REQUIRED` | [PAIR](#pair) | — |
| `PAIR_DEVICE_REVOKED` | [PAIR](#pair) | — |
| `PAIR_IDENTITY_UNAVAILABLE` | [PAIR](#pair) | — |
| `PAIR_UNTRUSTED_DEVICE` | [PAIR](#pair) | — |
| `PAIR_VERIFICATION_MISMATCH` | [PAIR](#pair) | — |
| `PREVIEW_ACCESS_DENIED` | [PREVIEW](#preview) | — |
| `PREVIEW_ACCESS_REVOKED` | [PREVIEW](#preview) | — |
| `PREVIEW_ACCESS_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_BUFFER_LIMIT` | [PREVIEW](#preview) | — |
| `PREVIEW_CHECK_BUSY` | [PREVIEW](#preview) | — |
| `PREVIEW_CHECK_CANCELLED` | [PREVIEW](#preview) | — |
| `PREVIEW_CHECK_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_CHECK_TIMEOUT` | [PREVIEW](#preview) | — |
| `PREVIEW_CLIENT_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_CLIENT_LIMIT` | [PREVIEW](#preview) | — |
| `PREVIEW_CLIENT_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_CLOSE_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_CONFIG_INVALID` | [PREVIEW](#preview) | — |
| `PREVIEW_CONFIG_READ` | [PREVIEW](#preview) | — |
| `PREVIEW_CONNECTION_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_CONNECTION_LIMIT` | [PREVIEW](#preview) | — |
| `PREVIEW_CONNECTION_TIMEOUT` | [PREVIEW](#preview) | — |
| `PREVIEW_CREDIT_DENIED` | [PREVIEW](#preview) | — |
| `PREVIEW_DIAGNOSTIC_LIMIT` | [PREVIEW](#preview) | — |
| `PREVIEW_DISCONNECTED` | [PREVIEW](#preview) | `PREVIEW_TRANSPORT_DISCONNECTED` |
| `PREVIEW_FRAME_DENIED` | [PREVIEW](#preview) | — |
| `PREVIEW_GATEWAY_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_HOST_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_HTTP_ERROR` | [PREVIEW](#preview) | — |
| `PREVIEW_HTTP_OK` | [PREVIEW](#preview) | — |
| `PREVIEW_IDENTITY_CHANGED` | [PREVIEW](#preview) | — |
| `PREVIEW_INSTANCE_UNSUPPORTED` | [PREVIEW](#preview) | — |
| `PREVIEW_INVITATION_INVALID` | [PREVIEW](#preview) | — |
| `PREVIEW_IPC_DENIED` | [PREVIEW](#preview) | — |
| `PREVIEW_LAUNCH_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_LEASE_CLOSE_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_LIST_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_LOCAL_IDENTITY_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_LOCAL_OWNER_REQUIRED` | [PREVIEW](#preview) | — |
| `PREVIEW_MOBILE_OPEN_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_MOBILE_STATUS_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_MOBILE_STREAM_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_NOT_RUNNING` | [PREVIEW](#preview) | — |
| `PREVIEW_OWNER_REQUIRED` | [PREVIEW](#preview) | — |
| `PREVIEW_PAID_REQUIRED` | [PREVIEW](#preview) | — |
| `PREVIEW_REMOTE_AUTHORITY_REPLACED` | [PREVIEW](#preview) | — |
| `PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_REMOTE_TARGET_REQUIRED` | [PREVIEW](#preview) | — |
| `PREVIEW_RESPONSE_LIMIT` | [PREVIEW](#preview) | — |
| `PREVIEW_SCREENSHOT_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_SECURE_STORAGE_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_SERVICE_CHANGED` | [PREVIEW](#preview) | — |
| `PREVIEW_SESSION_EXPIRED` | [PREVIEW](#preview) | — |
| `PREVIEW_SOURCE_CHANGED` | [PREVIEW](#preview) | — |
| `PREVIEW_START_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_START_TIMEOUT` | [PREVIEW](#preview) | — |
| `PREVIEW_STATIC_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_STATUS_UNAVAILABLE` | [PREVIEW](#preview) | — |
| `PREVIEW_STORAGE_CLEAR_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_STORAGE_READ_FAILED` | [PREVIEW](#preview) | — |
| `PREVIEW_TARGET_DENIED` | [PREVIEW](#preview) | — |
| `PREVIEW_TRANSPORT_DISCONNECTED` | [PREVIEW](#preview) | — |
| `PREVIEW_VIEWER_BUSY` | [PREVIEW](#preview) | — |
| `PREVIEW_VIEWER_CLOSED` | [PREVIEW](#preview) | — |
| `PROJECT_BUILD_FAILED` | [PROJECT](#project) | — |
| `PROJECT_CHECKING` | [PROJECT](#project) | `PROJECT_COMPATIBILITY_CHECKING` |
| `PROJECT_COMPATIBILITY_CHECKING` | [PROJECT](#project) | — |
| `PROJECT_COMPATIBILITY_READY` | [PROJECT](#project) | — |
| `PROJECT_DISCOVERED` | [PROJECT](#project) | `PROJECT_DISCOVERY_COMPLETED` |
| `PROJECT_DISCOVERY_COMPLETED` | [PROJECT](#project) | — |
| `PROJECT_MANIFEST_INVALID` | [PROJECT](#project) | — |
| `PROJECT_MANIFEST_MISSING` | [PROJECT](#project) | — |
| `PROJECT_READY` | [PROJECT](#project) | `PROJECT_COMPATIBILITY_READY` |
| `PROVIDER_SETUP_FAILED` | [PROVIDER](#provider) | — |
| `RELAY_BUFFER_LIMIT` | [RELAY](#relay) | — |
| `RUNTIME_CAPABILITY_DENIED` | [RUNTIME](#runtime) | — |
| `RUNTIME_PROFILE_UNSUPPORTED` | [RUNTIME](#runtime) | — |
| `RUNTIME_PROJECT_CRASHED` | [RUNTIME](#runtime) | — |
| `SAFETY_REPORT_INVALID` | [SAFETY](#safety) | — |
| `SAFETY_REPORT_RATE_LIMITED` | [SAFETY](#safety) | — |
| `SAFETY_REPORT_REVIEW_REQUIRED` | [SAFETY](#safety) | — |
| `SAFETY_REPORT_SETUP_REQUIRED` | [SAFETY](#safety) | — |
| `SAFETY_REPORT_UNAVAILABLE` | [SAFETY](#safety) | — |
| `SESSION_NOT_FOUND` | [SESSION](#session) | — |
| `SESSION_REPLACED_BY_NEWER_CLIENT` | [SESSION](#session) | — |
| `SESSION_SUPERSEDED` | [SESSION](#session) | `SESSION_REPLACED_BY_NEWER_CLIENT` |
| `STORE_BINDING_REQUIRED` | [STORE](#store) | — |
| `STORE_BUSY` | [STORE](#store) | `STORE_OPERATION_BUSY` |
| `STORE_HOST_ALREADY_BOUND` | [STORE](#store) | — |
| `STORE_HOST_MISMATCH` | [STORE](#store) | — |
| `STORE_MANAGE_EXISTING` | [STORE](#store) | — |
| `STORE_MONTHLY_PLAN_REQUIRED` | [STORE](#store) | — |
| `STORE_OPERATION_BUSY` | [STORE](#store) | — |
| `STORE_PRODUCT_CHANGED` | [STORE](#store) | — |
| `STORE_PRODUCT_UNAVAILABLE` | [STORE](#store) | — |
| `STORE_PROOF_MISSING` | [STORE](#store) | — |
| `STORE_PURCHASE_MISMATCH` | [STORE](#store) | — |
| `STORE_PURCHASE_UNVERIFIED` | [STORE](#store) | — |
| `STORE_REFRESH_DENIED` | [STORE](#store) | — |
| `STORE_REFRESH_FAILED` | [STORE](#store) | — |
| `STORE_REQUEST_DENIED` | [STORE](#store) | — |
| `STORE_REQUEST_FAILED` | [STORE](#store) | — |
| `STORE_REQUEST_INVALID` | [STORE](#store) | — |
| `STORE_RESPONSE_INVALID` | [STORE](#store) | — |
| `STORE_SERVICE_UNAVAILABLE` | [STORE](#store) | — |
| `STORE_SETUP_REQUIRED` | [STORE](#store) | — |
| `STORE_UNAVAILABLE` | [STORE](#store) | `STORE_SERVICE_UNAVAILABLE` |
| `STORE_UNVERIFIED` | [STORE](#store) | `STORE_PURCHASE_UNVERIFIED` |
| `STORE_VERIFICATION_UNAVAILABLE` | [STORE](#store) | — |
| `TOKEN_EXPIRED` | [TOKEN](#token) | `TOKEN_SESSION_EXPIRED` |
| `TOKEN_REPLAYED` | [TOKEN](#token) | `TOKEN_REPLAY_REJECTED` |
| `TOKEN_REPLAY_REJECTED` | [TOKEN](#token) | — |
| `TOKEN_SESSION_EXPIRED` | [TOKEN](#token) | — |
| `TOKEN_WRONG_DEVICE` | [TOKEN](#token) | — |
| `TOKEN_WRONG_PROJECT` | [TOKEN](#token) | — |
| `UPDATE_FAILED` | [UPDATE](#update) | `UPDATE_INSTALL_FAILED` |
| `UPDATE_FEED_UNAVAILABLE` | [UPDATE](#update) | — |
| `UPDATE_INSTALL_FAILED` | [UPDATE](#update) | — |
| `UPDATE_RESTART_BLOCKED` | [UPDATE](#update) | — |
| `UPDATE_UNAVAILABLE` | [UPDATE](#update) | `UPDATE_FEED_UNAVAILABLE` |
| `UPDATE_UNTRUSTED_REQUEST` | [UPDATE](#update) | — |
| `WAKE_HOST_UNAVAILABLE` | [WAKE](#wake) | — |
| `WAKE_PERMISSION_DENIED` | [WAKE](#wake) | — |
| `WAKE_SEND_FAILED` | [WAKE](#wake) | — |
| `WAKE_SETTINGS_SAVE_FAILED` | [WAKE](#wake) | — |
| `WAKE_UNAVAILABLE` | [WAKE](#wake) | `WAKE_HOST_UNAVAILABLE` |
| `WORKSPACE_CHECKPOINT_UNAVAILABLE` | [WORKSPACE](#workspace) | — |
| `WORKSPACE_EDIT_CONFLICT` | [WORKSPACE](#workspace) | — |
| `WORKSPACE_EDIT_DENIED` | [WORKSPACE](#workspace) | — |
| `WORKSPACE_SAVE_FAILED` | [WORKSPACE](#workspace) | — |

## Categories

Every code is grouped by its area prefix (30 areas, 304 codes). The area note says whether a fault is Amble's or the user's project.

### ACCOUNT

The Amble account service (sign-in, lease, entitlement).

- `ACCOUNT_ACCESS_BUSY`
- `ACCOUNT_ACCESS_PROOF_INVALID`
- `ACCOUNT_ACCESS_REQUEST_INVALID`
- `ACCOUNT_ACCESS_SETUP_REQUIRED`
- `ACCOUNT_ACCESS_UNAVAILABLE`
- `ACCOUNT_AUTH_FAILED`
- `ACCOUNT_AUTH_REQUIRED`
- `ACCOUNT_CLIENT_LIMIT`
- `ACCOUNT_CODE_INVALID`
- `ACCOUNT_DELETION_ALREADY_REQUESTED`
- `ACCOUNT_DELETION_BILLING_PENDING`
- `ACCOUNT_DELETION_BUSY`
- `ACCOUNT_DELETION_RECEIPT_INVALID`
- `ACCOUNT_DELETION_REQUEST_INVALID`
- `ACCOUNT_DELETION_RETRY_REQUIRED`
- `ACCOUNT_DELETION_REVIEW_REQUIRED`
- `ACCOUNT_DELETION_SETUP_REQUIRED`
- `ACCOUNT_EMAIL_INVALID`
- `ACCOUNT_PROVIDER_UNAVAILABLE`
- `ACCOUNT_REQUEST_FAILED`
- `ACCOUNT_REQUEST_INVALID`
- `ACCOUNT_RESPONSE_INVALID`
- `ACCOUNT_SERVER_CONFLICT`
- `ACCOUNT_SERVICE_UNAVAILABLE`
- `ACCOUNT_SETUP_REQUIRED`
- `ACCOUNT_STATUS_SUSPENDED`
- `ACCOUNT_STORAGE_UNAVAILABLE`
- `ACCOUNT_SUSPENDED` — deprecated string; emit/read `ACCOUNT_STATUS_SUSPENDED`
- `ACCOUNT_UNAVAILABLE` — deprecated string; emit/read `ACCOUNT_SERVICE_UNAVAILABLE`

### AGENT

Local agent session/runtime lifecycle.

- `AGENT_APPLY_FAILED`
- `AGENT_APPROVAL_REQUIRED`
- `AGENT_CONTEXT_CONSENT_REQUIRED`
- `AGENT_PLAN_INVALID`
- `AGENT_PLAN_NOT_FOUND`
- `AGENT_SCOPE_CHANGED`

### BILLING

Subscriptions and Stripe billing.

- `BILLING_ALREADY_SUBSCRIBED`
- `BILLING_BUSY` — deprecated string; emit/read `BILLING_OPERATION_BUSY`
- `BILLING_DOWNGRADE_NOT_ALLOWED`
- `BILLING_MANAGE_EXISTING`
- `BILLING_OPERATION_BUSY`
- `BILLING_REQUEST_INVALID`
- `BILLING_SERVICE_UNAVAILABLE`
- `BILLING_SETUP_REQUIRED`
- `BILLING_SIGNATURE_INVALID`
- `BILLING_UNAVAILABLE` — deprecated string; emit/read `BILLING_SERVICE_UNAVAILABLE`

### BUILD

Building the user's project or bundle.

- `BUILD_FAILED` — deprecated string; emit/read `PROJECT_BUILD_FAILED`
- `BUILD_TIMED_OUT`

### BUNDLE

Downloaded/loaded app bundle integrity.

- `BUNDLE_HASH_MISMATCH`
- `BUNDLE_ROLLED_BACK`
- `BUNDLE_TOO_LARGE`

### CLOUD

Optional cloud services (Demo Cloud, Cloud Save).

- `CLOUD_DEMO_AUTH_REQUIRED`
- `CLOUD_DEMO_CONFLICT`
- `CLOUD_DEMO_CONNECTOR_DENIED`
- `CLOUD_DEMO_INVALID`
- `CLOUD_DEMO_NOT_FOUND`
- `CLOUD_DEMO_PREVIEW_DENIED`
- `CLOUD_DEMO_QUOTA_EXCEEDED`
- `CLOUD_DEMO_SECRET_REJECTED`
- `CLOUD_HOST_UNSUPPORTED`
- `CLOUD_SAVE_AUTH_REQUIRED`
- `CLOUD_SAVE_BLOCKED`
- `CLOUD_SAVE_CONFIRMATION_REQUIRED`
- `CLOUD_SAVE_CONFLICT`
- `CLOUD_SAVE_INVALID`
- `CLOUD_SAVE_UNAVAILABLE`

### COMPAT

Project compatibility checks (framework/profile).

- `COMPAT_ASSET_MISSING`
- `COMPAT_DEPENDENCIES_NOT_INSTALLED`
- `COMPAT_ENTRY_MISSING`
- `COMPAT_SDK_MISMATCH`
- `COMPAT_UNSUPPORTED_NATIVE_MODULE`

### DIAGNOSTICS

The diagnostics export itself.

- `DIAGNOSTICS_EXPORT_FAILED`
- `DIAGNOSTICS_REPORT_EXPIRED`

### E2EE

End-to-end encryption handshake and transport.

- `E2EE_HANDSHAKE_TIMEOUT`
- `E2EE_PROTOCOL_ERROR`
- `E2EE_UPDATE_REQUIRED`

### IMAGE

Attachments and provider image transfer.

- `IMAGE_ATTACHMENT_CLEANUP_FAILED`
- `IMAGE_ATTACHMENT_DESTINATION_UNAVAILABLE`
- `IMAGE_ATTACHMENT_INVALID`
- `IMAGE_ATTACHMENT_PREPARATION_FAILED`
- `IMAGE_ATTACHMENT_REVIEW_REQUIRED`
- `IMAGE_ATTACHMENT_REVIEW_STALE`
- `IMAGE_ATTACHMENT_REVIEW_UNAVAILABLE`
- `IMAGE_ATTACHMENT_STAGING_UNAVAILABLE`
- `IMAGE_ATTACHMENT_VALIDATION_CANCELED`
- `IMAGE_ATTACHMENT_VALIDATION_UNAVAILABLE` (legacy hosts)
- `IMAGE_ATTACHMENT_VALIDATION_UNSUPPORTED`
- `IMAGE_ATTACHMENT_CHECKER_MISSING`
- `IMAGE_ATTACHMENT_CHECKER_FAILED`

### LOCAL

Local app toolkit (SQLite-backed apps).

- `LOCAL_APP_ACTION_DENIED`
- `LOCAL_APP_BACKUP_INVALID`
- `LOCAL_APP_CAPABILITY_UNAVAILABLE`
- `LOCAL_APP_CONFLICT`
- `LOCAL_APP_CURSOR_STALE`
- `LOCAL_APP_IMPORT_INVALID`
- `LOCAL_APP_INVALID`
- `LOCAL_APP_MEDIA_INVALID`
- `LOCAL_APP_NETWORK_UNAVAILABLE`
- `LOCAL_APP_PERMISSION_DENIED`
- `LOCAL_APP_PROVIDER_LIMIT`
- `LOCAL_APP_QUOTA`
- `LOCAL_APP_REVOKED`
- `LOCAL_APP_SCHEMA_UNSUPPORTED`
- `LOCAL_APP_STORAGE_FAILED`
- `LOCAL_APP_TRANSFER_EXPIRED`
- `LOCAL_APP_UNAUTHORIZED`
- `LOCAL_APP_UNAVAILABLE`

### MANIFEST

The project manifest (originai.json / app metadata).

- `MANIFEST_ID_CHANGED`
- `MANIFEST_ID_DUPLICATE`
- `MANIFEST_INVALID` — deprecated string; emit/read `PROJECT_MANIFEST_INVALID`
- `MANIFEST_MISSING` — deprecated string; emit/read `PROJECT_MANIFEST_MISSING`
- `MANIFEST_PATH_ESCAPE`
- `MANIFEST_UNKNOWN_CAPABILITY`

### NET

Local network discovery/transport.

- `NET_CONNECTION_INTERRUPTED`
- `NET_DESKTOP_OFFLINE`
- `NET_DISCOVERY_BLOCKED`
- `NET_PORT_UNAVAILABLE`
- `NET_TLS_FINGERPRINT_MISMATCH`

### NOTIFICATION

Push/local notifications.

- `NOTIFICATION_SUPPORT_CHECK_FAILED`

### OWNER

Owner/developer host access and admission.

- `OWNER_ACCESS_LIMIT`
- `OWNER_ACCESS_REVOKED`
- `OWNER_ADMISSION_DENIED`
- `OWNER_ADMISSION_UNAVAILABLE`
- `OWNER_APPROVAL_DENIED`
- `OWNER_APPROVAL_REQUIRED`
- `OWNER_APPROVAL_UNAVAILABLE`
- `OWNER_BUFFER_LIMIT`
- `OWNER_CLIENT_UPDATE_REQUIRED`
- `OWNER_CONNECTION_CLOSED`
- `OWNER_CONNECTION_DENIED_REPAIR_REQUIRED`
- `OWNER_CONNECTION_FAILED`
- `OWNER_CONNECTION_LIMIT`
- `OWNER_CONNECTION_UNAVAILABLE`
- `OWNER_CREDENTIAL_DENIED`
- `OWNER_ENROLLMENT_BUSY`
- `OWNER_ENROLLMENT_HOST_MISMATCH`
- `OWNER_ENROLLMENT_IN_PROGRESS`
- `OWNER_ENROLLMENT_UNSAVED_FILES`
- `OWNER_GRANT_DENIED`
- `OWNER_HOST_INVALID`
- `OWNER_HOST_LIMIT`
- `OWNER_HOST_UPDATE_REQUIRED`
- `OWNER_IDENTITY_DENIED`
- `OWNER_INVITATION_DENIED`
- `OWNER_LAN_DENIED`
- `OWNER_LAN_UNAVAILABLE`
- `OWNER_LOCAL_APPROVAL_REQUIRED`
- `OWNER_LOCAL_HOST_UNAVAILABLE`
- `OWNER_NATIVE_CLIENT_REQUIRED`
- `OWNER_PAIRING_RATE_LIMITED`
- `OWNER_PERMISSION_DENIED`
- `OWNER_PERMISSION_MISMATCH`
- `OWNER_PERMISSION_REVIEW_REQUIRED`
- `OWNER_RECORD_LIMIT`
- `OWNER_REPAIR_REQUIRED`
- `OWNER_REVOCATION_DENIED`
- `OWNER_SECURE_STORAGE_UNAVAILABLE`
- `OWNER_STORAGE_UNAVAILABLE`
- `OWNER_TRANSPORT_CLOSED`
- `OWNER_TRANSPORT_FAILED`
- `OWNER_TRANSPORT_UNAVAILABLE`

### PAIR

Pairing flow (legacy umbrella).

- `PAIR_CODE_EXPIRED`
- `PAIR_DEVICE_HOST_REQUIRED`
- `PAIR_DEVICE_REVOKED`
- `PAIR_IDENTITY_UNAVAILABLE`
- `PAIR_UNTRUSTED_DEVICE`
- `PAIR_VERIFICATION_MISMATCH`

### PAIRING

Device pairing identity, storage and limits.

- `PAIRING_CODE_INVALID`
- `PAIRING_HOST_INVALID`
- `PAIRING_HOST_UNAVAILABLE`
- `PAIRING_IDENTITY_DENIED`
- `PAIRING_IDENTITY_REQUIRED`
- `PAIRING_IDENTITY_STORAGE_UNAVAILABLE`
- `PAIRING_LIMIT_REACHED`
- `PAIRING_REAPPROVAL_REQUIRED`
- `PAIRING_REQUEST_CANCELLED`
- `PAIRING_REQUEST_FAILED`
- `PAIRING_RUNTIME_UPDATE_REQUIRED`
- `PAIRING_STORAGE_REPAIR_REQUIRED`

### PREVIEW

Live app preview (local, direct LAN and relay).

- `PREVIEW_ACCESS_DENIED`
- `PREVIEW_ACCESS_REVOKED`
- `PREVIEW_ACCESS_UNAVAILABLE`
- `PREVIEW_BUFFER_LIMIT`
- `PREVIEW_CHECK_BUSY`
- `PREVIEW_CHECK_CANCELLED`
- `PREVIEW_CHECK_FAILED`
- `PREVIEW_CHECK_TIMEOUT`
- `PREVIEW_CLIENT_FAILED`
- `PREVIEW_CLIENT_LIMIT`
- `PREVIEW_CLIENT_UNAVAILABLE`
- `PREVIEW_CLOSE_UNAVAILABLE`
- `PREVIEW_CONFIG_INVALID`
- `PREVIEW_CONFIG_READ`
- `PREVIEW_CONNECTION_FAILED`
- `PREVIEW_CONNECTION_LIMIT`
- `PREVIEW_CONNECTION_TIMEOUT`
- `PREVIEW_CREDIT_DENIED`
- `PREVIEW_DIAGNOSTIC_LIMIT`
- `PREVIEW_DISCONNECTED` — deprecated string; emit/read `PREVIEW_TRANSPORT_DISCONNECTED`
- `PREVIEW_FRAME_DENIED`
- `PREVIEW_GATEWAY_UNAVAILABLE`
- `PREVIEW_HOST_UNAVAILABLE`
- `PREVIEW_HTTP_ERROR`
- `PREVIEW_HTTP_OK`
- `PREVIEW_IDENTITY_CHANGED`
- `PREVIEW_INSTANCE_UNSUPPORTED`
- `PREVIEW_INVITATION_INVALID`
- `PREVIEW_IPC_DENIED`
- `PREVIEW_LAUNCH_FAILED`
- `PREVIEW_LEASE_CLOSE_UNAVAILABLE`
- `PREVIEW_LIST_FAILED`
- `PREVIEW_LOCAL_IDENTITY_UNAVAILABLE`
- `PREVIEW_LOCAL_OWNER_REQUIRED`
- `PREVIEW_MOBILE_OPEN_FAILED`
- `PREVIEW_MOBILE_STATUS_FAILED`
- `PREVIEW_MOBILE_STREAM_FAILED`
- `PREVIEW_NOT_RUNNING`
- `PREVIEW_OWNER_REQUIRED`
- `PREVIEW_PAID_REQUIRED`
- `PREVIEW_REMOTE_AUTHORITY_REPLACED`
- `PREVIEW_REMOTE_AUTHORITY_UNAVAILABLE`
- `PREVIEW_REMOTE_TARGET_REQUIRED`
- `PREVIEW_RESPONSE_LIMIT`
- `PREVIEW_SCREENSHOT_FAILED`
- `PREVIEW_SECURE_STORAGE_UNAVAILABLE`
- `PREVIEW_SERVICE_CHANGED`
- `PREVIEW_SESSION_EXPIRED`
- `PREVIEW_SOURCE_CHANGED`: the host changed the app for this workspace; updated
  viewers discard their old session and reopen the same saved connection. This
  signal does not grant access after revocation.
- `PREVIEW_START_FAILED`
- `PREVIEW_START_TIMEOUT`
- `PREVIEW_STATIC_UNAVAILABLE`
- `PREVIEW_STATUS_UNAVAILABLE`
- `PREVIEW_STORAGE_CLEAR_FAILED`
- `PREVIEW_STORAGE_READ_FAILED`
- `PREVIEW_TARGET_DENIED`
- `PREVIEW_TRANSPORT_DISCONNECTED`
- `PREVIEW_VIEWER_BUSY`
- `PREVIEW_VIEWER_CLOSED`

### PROJECT

The user's project: discovery, compatibility, launch.

- `PROJECT_BUILD_FAILED`
- `PROJECT_CHECKING` — deprecated string; emit/read `PROJECT_COMPATIBILITY_CHECKING`
- `PROJECT_COMPATIBILITY_CHECKING`
- `PROJECT_COMPATIBILITY_READY`
- `PROJECT_DISCOVERED` — deprecated string; emit/read `PROJECT_DISCOVERY_COMPLETED`
- `PROJECT_DISCOVERY_COMPLETED`
- `PROJECT_MANIFEST_INVALID`
- `PROJECT_MANIFEST_MISSING`
- `PROJECT_READY` — deprecated string; emit/read `PROJECT_COMPATIBILITY_READY`

### PROVIDER

AI provider setup and credentials.

Native Codex accounts (protocol `0.9.7-beta.69`):

- `PROVIDER_ACCOUNT_NOT_FOUND`, `PROVIDER_ACCOUNT_NAME_EXISTS`, `PROVIDER_ACCOUNT_LIMIT` — fix the selected account or its name/count.
- `PROVIDER_ACCOUNT_IN_USE` — switch saved/running conversations before removing this profile.
- `PROVIDER_ACCOUNT_SAVE_FAILED`, `PROVIDER_ACCOUNT_LIST_FAILED`, `PROVIDER_ACCOUNT_REMOVE_FAILED`, `PROVIDER_ACCOUNT_UPDATE_FAILED` — retain the draft/profile, reconnect and retry.
- `CODEX_ACCOUNT_CONTINUATION_UNAVAILABLE`, `CODEX_ACCOUNT_RESUME_FAILED`, `CODEX_ACCOUNT_HISTORY_UNAVAILABLE`, `CODEX_ACCOUNT_ARCHIVE_FAILED` — checked native resume/fork or history transfer could not retain the conversation; restore the original account and retry. Recovery keeps the original handle and does not create an empty replacement. Cross-home setup errors use fixed recovery codes and redact provider detail. With Automatic switching enabled, successful recovery can continue the pending request without another send. See [resume recovery](implementation/codex-resume-recovery-20261019.md).

- `PROVIDER_ACCOUNT_UNSUPPORTED`, `PROVIDER_ACCOUNT_SERVICE_REQUIRED`, `PROVIDER_ACCOUNT_LOGIN_FAILED` - choose a supported native service and complete host sign-in/catalog verification.
- `COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE` - restore the original native session/home. `COPILOT_ACCOUNT_SETUP_UNAVAILABLE`, `COPILOT_ACCOUNT_COMMAND_CONFLICT`, `COPILOT_ACCOUNT_NATIVE_FAILURE` - native user authentication or safe configured execution could not be established; native output is redacted.
- `PI_ACCOUNT_AUTH_UNSUPPORTED`, `OMP_ACCOUNT_AUTH_UNSUPPORTED`, `OMP_ACCOUNT_LOGIN_FAILED` - pinned native setup is unsupported or failed; Pi has no managed RPC login. `PI_ACCOUNT_CONTINUATION_UNAVAILABLE`, `OMP_ACCOUNT_CONTINUATION_UNAVAILABLE` - the checked original native session file could not be admitted.
- `OPENCODE_ACCOUNT_AUTH_UNVERIFIED` - stored auth alone cannot prove a completed native OAuth login. `OPENCODE_ACCOUNT_SERVICE_MISMATCH` - choose an OpenAI model/role for the managed account. `OPENCODE_ACCOUNT_RUNTIME_FAILED` - sanitized quota/auth/native failure. `OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE`, `OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE` - restore the original storage/account; native history/rewind identity or bounded snapshot paths could not be preserved safely.

- `MANAGED_PROVIDER_CREDENTIAL_EXHAUSTED` — deprecated, inert (Amble AI removed 2026-11-17, ADR-0148); only an older host can still send it
- `MANAGED_PROVIDER_CREDENTIAL_EXPIRED` — deprecated, inert; see above
- `MANAGED_PROVIDER_CREDENTIAL_MISSING` — deprecated, inert; see above
- `MANAGED_PROVIDER_NOT_ENTITLED` — deprecated, inert; see above
- `MANAGED_PROVIDER_UNAVAILABLE` — deprecated, inert; a saved record naming a removed hosted model loads as an unavailable provider, so show the provider default
- `PROVIDER_SETUP_FAILED`

### RELAY

The encrypted relay transport.

- `RELAY_BUFFER_LIMIT`

### RUNTIME

The host runtime running the user's app.

- `RUNTIME_CAPABILITY_DENIED`
- `RUNTIME_PROFILE_UNSUPPORTED`
- `RUNTIME_PROJECT_CRASHED`

### SAFETY

Safety reporting.

- `SAFETY_REPORT_INVALID`
- `SAFETY_REPORT_RATE_LIMITED`
- `SAFETY_REPORT_REVIEW_REQUIRED`
- `SAFETY_REPORT_SETUP_REQUIRED`
- `SAFETY_REPORT_UNAVAILABLE`

### SESSION

Client session lifetime and ownership.

- `SESSION_NOT_FOUND`
- `SESSION_REPLACED_BY_NEWER_CLIENT`
- `SESSION_SUPERSEDED` — deprecated string; emit/read `SESSION_REPLACED_BY_NEWER_CLIENT`

### STORE

Native app-store purchase/verification.

- `STORE_BINDING_REQUIRED`
- `STORE_BUSY` — deprecated string; emit/read `STORE_OPERATION_BUSY`
- `STORE_HOST_ALREADY_BOUND`
- `STORE_HOST_MISMATCH`
- `STORE_MANAGE_EXISTING`
- `STORE_MONTHLY_PLAN_REQUIRED`
- `STORE_OPERATION_BUSY`
- `STORE_PRODUCT_CHANGED`
- `STORE_PRODUCT_UNAVAILABLE`
- `STORE_PROOF_MISSING`
- `STORE_PURCHASE_MISMATCH`
- `STORE_PURCHASE_UNVERIFIED`
- `STORE_REFRESH_DENIED`
- `STORE_REFRESH_FAILED`
- `STORE_REQUEST_DENIED`
- `STORE_REQUEST_FAILED`
- `STORE_REQUEST_INVALID`
- `STORE_RESPONSE_INVALID`
- `STORE_SERVICE_UNAVAILABLE`
- `STORE_SETUP_REQUIRED`
- `STORE_UNAVAILABLE` — deprecated string; emit/read `STORE_SERVICE_UNAVAILABLE`
- `STORE_UNVERIFIED` — deprecated string; emit/read `STORE_PURCHASE_UNVERIFIED`
- `STORE_VERIFICATION_UNAVAILABLE`

### TOKEN

Short-lived launch/session tokens.

- `TOKEN_EXPIRED` — deprecated string; emit/read `TOKEN_SESSION_EXPIRED`
- `TOKEN_REPLAYED` — deprecated string; emit/read `TOKEN_REPLAY_REJECTED`
- `TOKEN_REPLAY_REJECTED`
- `TOKEN_SESSION_EXPIRED`
- `TOKEN_WRONG_DEVICE`
- `TOKEN_WRONG_PROJECT`

### UPDATE

App/flutter self-update.

- `UPDATE_FAILED` — deprecated string; emit/read `UPDATE_INSTALL_FAILED`
- `UPDATE_FEED_UNAVAILABLE`
- `UPDATE_INSTALL_FAILED`
- `UPDATE_RESTART_BLOCKED`
- `UPDATE_UNAVAILABLE` — deprecated string; emit/read `UPDATE_FEED_UNAVAILABLE`
- `UPDATE_UNTRUSTED_REQUEST`

### WAKE

Remote host wake-on-LAN.

- `WAKE_HOST_UNAVAILABLE`
- `WAKE_PERMISSION_DENIED`
- `WAKE_SEND_FAILED`
- `WAKE_SETTINGS_SAVE_FAILED` — host wake settings could not be saved or acknowledged; reconnect and retry. Saved values remain authoritative.
- `WAKE_UNAVAILABLE` — deprecated string; emit/read `WAKE_HOST_UNAVAILABLE`

### WORKSPACE

Workspace files, editing and git.

- `WORKSPACE_CHECKPOINT_UNAVAILABLE`
- `WORKSPACE_EDIT_CONFLICT`
- `WORKSPACE_EDIT_DENIED`
- `WORKSPACE_SAVE_FAILED`

## Legacy codes

These stay valid forever and normalize to their successor through `diagnosticCodeFor`.

- `ACCOUNT_SUSPENDED` → `ACCOUNT_STATUS_SUSPENDED`
- `ACCOUNT_UNAVAILABLE` → `ACCOUNT_SERVICE_UNAVAILABLE`
- `BILLING_BUSY` → `BILLING_OPERATION_BUSY`
- `BILLING_UNAVAILABLE` → `BILLING_SERVICE_UNAVAILABLE`
- `BUILD_FAILED` → `PROJECT_BUILD_FAILED`
- `MANIFEST_INVALID` → `PROJECT_MANIFEST_INVALID`
- `MANIFEST_MISSING` → `PROJECT_MANIFEST_MISSING`
- `PROJECT_CHECKING` → `PROJECT_COMPATIBILITY_CHECKING`
- `PROJECT_DISCOVERED` → `PROJECT_DISCOVERY_COMPLETED`
- `PROJECT_READY` → `PROJECT_COMPATIBILITY_READY`
- `PREVIEW_DISCONNECTED` → `PREVIEW_TRANSPORT_DISCONNECTED`
- `SESSION_SUPERSEDED` → `SESSION_REPLACED_BY_NEWER_CLIENT`
- `STORE_BUSY` → `STORE_OPERATION_BUSY`
- `STORE_UNAVAILABLE` → `STORE_SERVICE_UNAVAILABLE`
- `STORE_UNVERIFIED` → `STORE_PURCHASE_UNVERIFIED`
- `TOKEN_EXPIRED` → `TOKEN_SESSION_EXPIRED`
- `TOKEN_REPLAYED` → `TOKEN_REPLAY_REJECTED`
- `UPDATE_FAILED` → `UPDATE_INSTALL_FAILED`
- `UPDATE_UNAVAILABLE` → `UPDATE_FEED_UNAVAILABLE`
- `WAKE_UNAVAILABLE` → `WAKE_HOST_UNAVAILABLE`

## User-facing sentences

The text a person actually sees for a code lives in the message maps: `app/packages/app/src/utils/connection-failure.ts`, `app/packages/app/src/features/mobile-viewer/app-launcher/launch.ts`, and the root app's `supabase-account.ts` / `connection-failure` maps.


## LAN video playback

The foundation protocol `src/errors.ts` owns `VIDEO_PLAYBACK_DIAGNOSTIC_CODES`.
`VIDEO_PLAYBACK_FAILED` covers decoding or source failure and offers reopening or the
existing Download action. `VIDEO_DISCONNECTED` asks the person to reconnect and reopen.
`VIDEO_CLIENT_UPDATE_REQUIRED` identifies a receiver without the native/desktop bridge.
`VIDEO_BROWSER_UNAVAILABLE` identifies missing service-worker or secure-context support.
Existing `DOWNLOAD_DENIED`, `DOWNLOAD_CHANGED`, `DOWNLOAD_LIMIT` and `DOWNLOAD_FAILED`
remain the host transfer diagnostics; no filesystem authority is added.

## Reviewed checkpoint restoration and setup import

`REWIND_PREVIEW_UNSUPPORTED` identifies a connected host without reviewed file
restoration. Update Amble on that computer; conversation-only recovery remains.
`REWIND_REVIEW_REQUIRED` refuses an older client's unreviewed file/both request
before writing and asks it to update or restore the conversation only.
`REWIND_STALE_REVIEW` rejects expired/reused or changed scope/revision tokens;
`REWIND_ACCESS_DENIED` retains current host authorization denial.
`REWIND_FAILED` and `REWIND_WRITE_REFUSED` report a proven zero-write failure.
`REWIND_APPLY_FAILED` labels confirmed partial or unproven outcomes with recovery
guidance. Never claim nothing changed when the writer's outcome is unknown.
These strings do not broaden authority; ADR0064 and the one-use reviewed writer
retain coverage, revision, claim and current-permission checks.

`SETUP_IMPORT_UNSUPPORTED` refuses a new setup preview/apply locally when the host
does not advertise `setupImport`. `SETUP_IMPORT_DENIED` retains the capable host's
Owner-only decision; UI visibility and capability presence do not grant access.

## Completed download actions and hosted conversation snapshots

`DOWNLOAD_OPEN_FAILED` and `DOWNLOAD_REVEAL_FAILED` are safe client recovery
wrappers for explicit saved-file actions. Keep the completed notice and retry,
or use the other available action. A completed save stays valid for the session
and retires only when the renderer releases the notice or the file no longer
matches; a missing or changed opaque save ID does not authorize a raw path
fallback. Existing host transfer diagnostics retain their meaning; neither
wrapper adds filesystem authority.

The additive foundation `conversation-shares` protocol leaf owns
`ACCOUNT_AUTH_REQUIRED`, `SESSION_LINK_INVALID`, `SESSION_LINK_UNAVAILABLE`,
`SESSION_LINK_NOT_FOUND`, `SESSION_LINK_LIMIT`, `SESSION_LINK_CONFLICT` and
`SESSION_LINK_SETUP_REQUIRED`. Sign in for owner management; review a new snapshot
after an invalid selection; refresh management after an unknown upload outcome;
use a new explicit create intent after a confirmed conflict. An unavailable or
expired/revoked public capability yields a fixed unavailable view without echoing
the URL, secret or uploaded text. Setup and quota failures are distinguished from
an upload whose outcome is unknown. Existing local export/import remains usable.

The optional microphone hook returns `DICTATION_CAPTURE_UNAVAILABLE` when its
installed-plugin, computer, connection or visibility lease cannot admit capture,
and sanitizes recorder failures as `DICTATION_CAPTURE_FAILED`. These are public
hook diagnostics, not proof that microphone permission or a native transcription
runtime is available. The optional Whisper package retains its own bounded
runtime/model diagnostics and never displays raw native paths or process output.

## Optional Files metadata and comparison reads - 2026-10-16

These source additions use protocol `0.9.7-beta.154`. Their tests and runtime
checks are unrun; the [implementation record](implementation/fork-recommendations-20261016.md)
tracks scope, retention and pending validation. These codes confer no permission.

| Code | Owning boundary and recovery |
| --- | --- |
| `FILE_GIT_STATUS_UNAVAILABLE` | The SDK cannot negotiate the new owned metadata stream, or the admitted host read/watch cannot supply a valid snapshot. Existing Files remains usable; reconnect, refresh or update the affected computer as applicable. Raw Git stderr and paths are omitted. |
| `FILE_GIT_STATUS_LIMITED` | The metadata read reached its output or entry bound. Returned entries remain partial; an absent badge is not evidence that a path is clean. Existing Changes remains available for review. |
| `PERMISSION_DENIED` in `checkout.file_status.ended` | The current source lost metadata access. Clear only that subscription's projected data and stop its producer; pairing, stored names and cached metadata cannot restore authority. |
| `DEVELOPER_ACCESS_DENIED` | Current project/workspace authority failed at metadata admission or reply projection. No file metadata is returned. Restore an actual grant or choose authorized work. |
| `CHECKOUT_COMPARISON_UNAVAILABLE` | The SDK refuses an unsupported explicit comparison before transport. Keep the saved choice visible, update the supporting computer or explicitly use the workspace base. The current Developer Session Changes surface does not advertise this feature. |
| `NOT_ALLOWED` from comparison resolution | A canonical comparison ref is invalid, absent, noncommit or otherwise unavailable. Choose another available local/remote ref or explicitly reset to the workspace base. Fixed messages omit private Git diagnostics. |

A `not-git` Files snapshot is an explicit source state, not a failed search or a
permission grant. Offline data may remain last known within the same scope;
denied metadata is withdrawn. Client-supplied subscription IDs and nonmodern
metadata sources are refused before watch setup. Legacy checkout errors and
canonical mutation-base mismatch guards keep their existing meanings.

Saved test runs add no daemon diagnostic enum. Existing receipt, filesystem,
conversation and artifact failures retain their owners. Storage failure must not
prevent Tests or clean a completed receipt before durable acknowledgement;
missing/unfinished receipts remain not reported. Restored freshness is unknown.
Denial hides projected saved content without deleting durable history or writing
Forget tombstones: **SOURCE_CORRECTED / UNRUN**. Fresh authorization can restore
the same journal. Its new regression remains unrun. Status changes reset pending
history actions/previews; outcome labels reuse existing translated check statuses
and retain unknown/unreported states. Metadata-only Forget remains a separate
confirmed action.


`VERIFICATION_RUNS_STORAGE_UNAVAILABLE` means device-local history could not be
read or validated. No Save, Forget or receipt cleanup may treat that failure as
empty storage. Preserve the stored bytes and retry a read before later mutation;
never include raw journal data in diagnostics.

## Local project folder picker

`AMBLE_PROJECT_DIRECTORY_PICKER_FAILED`: Amble could not open or read the local
folder chooser. The parent search and existing drafts remain available; retry
Browse folders or use the parent path search. No folder is created by this error.

## Managed provider installation

These codes identify Amble host preparation and preserve the existing fixed recipes,
consent, permission checks and private diagnostic output. Raw npm output and host
paths stay private. A failed or uncertain install never marks a provider ready.

| Code | Meaning and recovery |
| --- | --- |
| `PROVIDER_INSTALL_CANCELLED` | Installation cancelled. Choose Install and continue when you are ready. |
| `PROVIDER_INSTALL_BUSY` | Another provider installation is running on this computer. Wait for it to finish, then try again. |
| `PROVIDER_INSTALL_CLOSED` | The host installer is shutting down. Reconnect to the selected computer, then try again. |
| `PROVIDER_INSTALL_UNAVAILABLE` | This provider has no automatic installer on this host. Use its official installation instructions. |
| `PROVIDER_INSTALL_UPDATE_UNAVAILABLE` | This host has no bundled update for this provider. Check its installed version in Settings > AI & agents. |
| `PROVIDER_INSTALL_REVOKED` | Installation access was revoked. Ask the computer owner to restore host-management access before trying again. |
| `PROVIDER_INSTALL_UNTRUSTED_REQUEST` | This window cannot use the installer. Open setup in the Amble desktop app and try again. |
| `PROVIDER_INSTALL_INVALID_REQUEST` | The installation request was invalid. Close setup, reopen it and try again. If it repeats, update Amble. |
| `PROVIDER_INSTALL_LOCAL_HOST_REQUIRED` | Amble could not confirm the local host. Reconnect to the selected computer and open setup again. |
| `PROVIDER_INSTALL_HOST_MISMATCH` | The connected computer does not match the selected host. Select the intended computer and open setup again. |
| `PROVIDER_INSTALL_CUSTOM_COMMAND` | This provider uses a custom launch command. Review it in Settings > AI & agents; Amble will not replace it automatically. |
| `PROVIDER_INSTALL_CONFIG_CHANGED` | Provider settings changed during installation. Check the current settings, then try again. |
| `PROVIDER_INSTALL_DISK_FULL` | The host ran out of storage during installation. Free disk space on the selected computer, then try again. |
| `PROVIDER_INSTALL_PERMISSION` | The host denied file access during installation. Check Amble's storage permissions and security-software alerts on that computer. |
| `PROVIDER_INSTALL_FILE_BUSY` | An installation file is in use on the host. Close programs using it, then try again. |
| `PROVIDER_INSTALL_DNS` | The host could not find the download server. Check that computer's internet connection and DNS settings, then try again. |
| `PROVIDER_INSTALL_CONNECTION_REFUSED` | The download connection was refused. Check firewall or proxy rules on the host, then try again. |
| `PROVIDER_INSTALL_CONNECTION_RESET` | The download connection was interrupted. Check the host's internet connection, then try again. |
| `PROVIDER_INSTALL_NETWORK_UNREACHABLE` | The host cannot reach the download network. Check its internet, VPN and proxy settings, then try again. |
| `PROVIDER_INSTALL_TIMEOUT` | An installation step timed out on the host. Check its internet connection and try again; a slow download may need more time. |
| `PROVIDER_INSTALL_CERTIFICATE` | The host could not verify the download server's certificate. Check its date, time and trusted certificates, or ask your network administrator. |
| `PROVIDER_INSTALL_DOWNLOAD_DENIED` | The download server denied access. Check the host's network restrictions or ask your network administrator. |
| `PROVIDER_INSTALL_PROXY_AUTH` | The host's proxy requires sign-in. Ask your network administrator about access to nodejs.org and registry.npmjs.org. |
| `PROVIDER_INSTALL_DOWNLOAD_NOT_FOUND` | The required download was not found on the server. Update Amble or use the provider's official installation instructions. |
| `PROVIDER_INSTALL_RATE_LIMITED` | The download server is limiting requests. Wait a few minutes, then try again. |
| `PROVIDER_INSTALL_DOWNLOAD_UNAVAILABLE` | The download server reported a temporary failure. Wait a few minutes, then try again. |
| `PROVIDER_INSTALL_DOWNLOAD` | The host could not download the installer. The exact cause is unknown. Check its internet access, then try again. |
| `PROVIDER_INSTALL_INTEGRITY` | The download failed its integrity check. Amble stopped it for safety. Retry; if it repeats, update Amble or contact support with this code. |
| `PROVIDER_INSTALL_PLATFORM` | This installer does not support the host's operating system or processor. Use the provider's official instructions to check supported systems. |
| `PROVIDER_INSTALL_ARCHIVE` | Amble could not safely unpack the installer. Retry the download; if it repeats, update Amble or contact support with this code. |
| `PROVIDER_INSTALL_ASSETS` | Amble's bundled installation files are missing or invalid. Update or reinstall Amble on the host, then try again. |
| `PROVIDER_INSTALL_PACKAGE_CONFLICT` | The bundled provider dependencies could not be installed together. Update Amble or contact support with this code. |
| `PROVIDER_INSTALL_PACKAGE_SETUP` | The provider's package installer failed on the host. Its exact cause is unknown. Retry or use the official installation instructions. |
| `PROVIDER_INSTALL_RUNTIME` | Amble could not prepare its private installer runtime on the host. Retry; if it repeats, update Amble or contact support with this code. |
| `PROVIDER_INSTALL_BINARY` | The installed provider's launch files are missing or invalid. Retry installation; if it repeats, update Amble or use the official instructions. |
| `PROVIDER_INSTALL_LAUNCH` | The installed provider could not start on the host. Check security-software alerts and system requirements, then retry. |
| `PROVIDER_INSTALL_RECEIPT` | Amble could not save the installation record on the host. Check storage permissions and free space, then try again. |
| `PROVIDER_INSTALL_CHECK` | The host could not find the provider after installation. Choose Check again; if it is still missing, retry installation. |
| `PROVIDER_INSTALL_VERSION_CHECK` | The installed provider did not report the required version. Check its version in Settings > AI & agents, then retry the update. |
| `PROVIDER_INSTALL_HOST_UNAVAILABLE` | Amble could not contact the selected host's installer. Reconnect to that computer, then try again. |
| `PROVIDER_INSTALL_CONFIGURATION` | Amble could not read the host's provider settings. Check the host connection and your management access, then reopen setup. |
| `PROVIDER_INSTALL_ACTIVATION` | Amble could not confirm activation on the host. The files were kept. Choose Check again before retrying installation. |
| `PROVIDER_INSTALL_FAILED` | Installation failed for an unknown reason. Retry or use the provider's official instructions. Contact Amble support with this code if it repeats. |

## v0.2.0 agent engineering diagnostics

The additive beta.172 shared error registry records bounded diagnostic families:

| Family | Meaning and recovery |
| --- | --- |
| `AGENT_ENGINEERING_*` | The retained host/project/agent, native session, permission or output proof is unavailable or changed. Reopen the current destination and refresh; keep the draft. Native read tools accept no caller-supplied root or grant. |
| `TASK_CONTEXT_*` | A selected context plan, revision, companion package or bound output is unavailable. Review Skills or Memory and prepare a fresh plan before explicit insertion. |
| `WORKER_RETRIEVAL_*` | Authorized lexical/Knowledge/semantic sources, current citations or bounded round state are unavailable. Review the reported selected dependency, narrow the packet and retry explicitly; indexing is never enabled by retrieval. |
| `RUN_EVIDENCE_*` | Evidence, its current source or native admission binding is missing, changed or denied. Refresh the exact run; past executions without receipts remain unknown. These codes do not settle or cancel tasks. |
| `PROVIDER_CONFORMANCE_*` | The current executable/session/version or explicitly selected native connection cannot qualify a capability. Refresh the selected runtime or use its existing tool diagnostics; configuration/delivery does not prove instruction consumption. |
| `SKILL_EFFECTIVENESS_*` | An immutable skill, actual run observation or reviewed comparison preview is unavailable or stale. Re-select exact versions and a conversation, inspect profiles and limits, then explicitly admit through the existing project experiment owner. No outcome promotes a version automatically. |
| `PROJECT_LESSONS_*` | Selected committed evidence, Memory scope, proposal revision or review state cannot be revalidated. Keep the draft, reload exact evidence and review conflicts or withdrawal before saving/recalling. |
| `CONFIGURATION_PREFLIGHT_*` | The exact selected inert snapshot or authorized package cannot be read or fully scanned. Return to its existing setup/plugin/tool review and review the current content. A static finding never approves execution. |

Individual codes are exported from `app/packages/protocol/src/errors.ts`. Existing
filesystem, Memory, evaluation and transport codes retain their original owners.
Native run tokens, raw commands, credential values and private transcript content
are not included in these diagnostic strings. See the isolated
[v0.2.0 implementation record](implementation/v020-ecc-engineering-20261024.md)
for exact source/check status; registration is not release or provider acceptance.

## Desktop pet window and add-on runtime

`PET_OVERLAY_SHEET_UNREADABLE` (catalog 0.2.34): Amble could not read the picture of a pet
pinned to the desktop, so its desktop window is not opened and the pet stays beside the chat.
The bot's pet settings show the code. Turn **Show pet on the desktop** off and on to try again,
or import the pet again. The app reads an imported pet's stored picture directly; the desktop
content policy refuses fetching a `blob:` address, so nothing may read one that way.

`ADDON_WEB_FILE_DAMAGED`: the desktop app refused to serve a file of an add-on's own interface
because its size or SHA-256 no longer matches the add-on's `editor-web/manifest.json`. Remove the
add-on in Settings > Plugins and install it again.

`ADDON_CAPTURE_OS_DENIED`: the person allowed an add-on to use the camera, microphone or screen
recording, but the operating system refuses it. The dialog names the privacy setting to change.

`ADDON_CAPTURE_UNAVAILABLE`: an add-on asked to record the screen and no screen or window could be
listed or started. Nothing is recorded.

`ADDON_RUNTIME_FILE_DAMAGED` and `ADDON_RUNTIME_FILE_MISSING` (catalog 0.2.34): the desktop app
serves a bundled add-on's runtime files from its own origin instead of running them from a
`blob:` address. It serves only files named in the add-on's `vendor/PROVENANCE.json`, and only
when their size and SHA-256 still match it. A file that differs is reported as damaged and a file
that cannot be read as missing; both are refused with "not found", and the add-on reports its own
code (for the Video Editor, `VIDEO_EDITOR_CAPTION_RUNTIME_MISSING`/`BLOCKED`). Reinstall Amble to
restore the packaged files.

## Local usage history

`USAGE_HISTORY_READ_FAILED` labels a failed read of this host's local agent transcripts in the
Usage modal's History tab. It carries the host or transport detail after the code. Refresh the
tab, confirm the host is connected and its transcript directories are readable, then retry.
