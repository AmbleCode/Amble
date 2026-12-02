# Error and diagnostic codes

Every failure a user or log can see carries one stable code. A support reader must be
able to tell **what failed, for whom, and whether the fault is Amble (formerly Amble) or the user's own
project** from the code alone. The catalog is `packages/protocol/src/errors.ts`
(`DIAGNOSTIC_CODES`); the foundation daemon and app use the same shape. The index of what
each code means is the [diagnostic code reference](diagnostic-codes.md).

## Shape

```
AREA_SUBJECT_CONDITION
```

- `SCREAMING_SNAKE_CASE`, `^[A-Z][A-Z0-9_]{2,63}$`.
- At least three segments, so the code names the boundary, the failing thing and the
  condition. `ACCOUNT_CLIENT_LIMIT` says account / client / limit.
- The key and its value are identical strings. Never build a code by concatenating
  runtime values; add a static code instead.

<a id="attribution-amble-vs-the-users-project"></a>

## Attribution: Amble vs the user's project

The first segment names the owner boundary, so a reader can triage without the message:

- **Platform (Amble's fault or Amble's policy):** `ACCOUNT`, `BILLING`, `OWNER`, `PAIRING`,
  `PREVIEW`, `HOST`, `IMAGE`, `STORE`, `UPDATE`, `WAKE`, `TOKEN`, `SESSION`, `RELAY`,
  `HUB`, `SAFETY`, `PROVIDER`, `PLUGIN`, `NOTIFICATION`, `VOICE`,
  `TERMINAL`, `WORKSPACE`, `CONFIG`, `COMPAT`.
- **The user's project or app:** prefix `PROJECT_` — `PROJECT_BUILD_FAILED`,
  `PROJECT_MANIFEST_INVALID`, `PROJECT_RUNTIME_CRASHED`. A failure caused by their code,
  dependencies, configuration or generated app belongs here, not under a platform area.

Prefer the most specific subject and condition. `IMAGE_ATTACHMENT_DESTINATION_UNAVAILABLE`
tells the reader the attachment, the missing thing and the condition; `PREVIEW_FAILED`
does not.

## Stability

Codes appear in logs, telemetry and support tickets. **Add, never rename or repurpose.**
`docs/GLOSSARY.md` and the operating manual make this a contract: an old client or a saved
support ticket must keep meaning the same thing forever.

When a code is too vague to diagnose, add a descriptive successor and map the old one to
it; do not change the old string. Adding a code is additive — bump the
`packages/protocol` version, no ADR. Renaming or removing one needs an ADR that states the
migration for an already-installed client.

## Enforcement

`packages/protocol/src/errors.test.ts` fails if a catalog code is malformed, if a key and
value disagree, if two codes collide, or if a **new** code has fewer than three segments.
The two-segment codes listed in `LEGACY_SHORT_CODES` predate this rule; they are
grandfathered and may only shrink. When you touch one, add a descriptive successor.

## Grandfathered codes and their successors

Twenty two-segment codes predate the three-segment rule. Each keeps its exact wire string
forever; `LEGACY_DIAGNOSTIC_CODE_SUCCESSORS` (`packages/protocol/src/errors.ts`) maps it to
a descriptive successor, and `diagnosticCodeFor(code)` normalizes a legacy code for logs,
telemetry and message lookup. Emit the successor in new code.

| Legacy | Descriptive successor |
| --- | --- |
| `ACCOUNT_SUSPENDED` | `ACCOUNT_STATUS_SUSPENDED` |
| `ACCOUNT_UNAVAILABLE` | `ACCOUNT_SERVICE_UNAVAILABLE` |
| `BILLING_BUSY` | `BILLING_OPERATION_BUSY` |
| `BILLING_UNAVAILABLE` | `BILLING_SERVICE_UNAVAILABLE` |
| `BUILD_FAILED` | `PROJECT_BUILD_FAILED` |
| `MANIFEST_INVALID` | `PROJECT_MANIFEST_INVALID` |
| `MANIFEST_MISSING` | `PROJECT_MANIFEST_MISSING` |
| `PROJECT_CHECKING` | `PROJECT_COMPATIBILITY_CHECKING` |
| `PROJECT_DISCOVERED` | `PROJECT_DISCOVERY_COMPLETED` |
| `PROJECT_READY` | `PROJECT_COMPATIBILITY_READY` |
| `PREVIEW_DISCONNECTED` | `PREVIEW_TRANSPORT_DISCONNECTED` |
| `SESSION_SUPERSEDED` | `SESSION_REPLACED_BY_NEWER_CLIENT` |
| `STORE_BUSY` | `STORE_OPERATION_BUSY` |
| `STORE_UNAVAILABLE` | `STORE_SERVICE_UNAVAILABLE` |
| `STORE_UNVERIFIED` | `STORE_PURCHASE_UNVERIFIED` |
| `TOKEN_EXPIRED` | `TOKEN_SESSION_EXPIRED` |
| `TOKEN_REPLAYED` | `TOKEN_REPLAY_REJECTED` |
| `UPDATE_FAILED` | `UPDATE_INSTALL_FAILED` |
| `UPDATE_UNAVAILABLE` | `UPDATE_FEED_UNAVAILABLE` |
| `WAKE_UNAVAILABLE` | `WAKE_HOST_UNAVAILABLE` |

Migrate an emitter by swapping the legacy constant for the successor. Nothing breaks in
the meantime: the legacy string is still valid and still maps.

## Foundation (`@getpaseo/protocol`)

Foundation has no central catalog; the daemon, desktop and app carry their own stable
string codes. The app normalizes a legacy code to a descriptive successor at the display
boundary via `diagnosticCodeFor` in
`app/packages/app/src/utils/diagnostic-codes.ts`, so an emitted
`PREVIEW_DISCONNECTED` reads as `PREVIEW_TRANSPORT_DISCONNECTED` without changing what is
sent. Existing emitted foundation strings stay stable; changing one is a versioned
`@getpaseo/protocol` decision under `docs/protocol-compatibility.md`, not a rename. Migrate
an emitter only when that versioned change is approved.

## User-facing copy

Native preview source additions (catalog 0.2.20) use `NATIVE_COMMAND_*` for bounded
process failures, `ANDROID_*` for build/target/input failures, `NATIVE_IOS_*` for
selection/build/launch failures, and `IOS_CAPTURE_*` for screenshot and scratch-file
failures. `NATIVE_ARTIFACT_PATH_DENIED` rejects managed-output traversal or symlink escape.
Session/grant/frame/input codes distinguish authorization, stale identity and replay.
`ANDROID_PREVIEW_CANCELLED` is the new descriptive cancellation code; no released code
was renamed. The public XCTest host fixture returns only the fixed input diagnostics
`NATIVE_INPUT_INVALID` and `NATIVE_INPUT_FAILED` (plus the existing stop/authorization
denials); it never forwards XCTest, JSON, filesystem or simulator text. Fixed codes never
include raw tool output or filesystem paths.

Native channel version 2 is described in [ADR-0026](adr/0026-native-preview-channel.md).
The existing authenticated preview host denies uncomposed or unauthorized native access
with its bounded preview denial. The native panel renders fixed remediation copy;
release qualification remains open in the dated native-preview evidence record.

Native client `NATIVE_RESPONSE_INVALID` rejects malformed or stale metadata/chunk replies
and closes the channel. `NATIVE_CHANNEL_BUSY` rejects overlapping capture/input operations
so the client cannot create unbounded pending work.

Managed command-line-tool setup uses `ANDROID_SETUP_LICENSE_REQUIRED` for missing or
stale explicit consent, `ANDROID_SETUP_PATH_DENIED` for owned-storage boundary failures,
`ANDROID_SETUP_CANCELLED` for cancellation, and `ANDROID_SETUP_UNAVAILABLE` for a failed
or unsupported installation. The lower-level `MANAGED_TOOL_*` diagnostics distinguish
hash, provenance, download and cleanup rejection in focused tests. Setup requests require
host-management authority in addition to approved workspace development access. Terms and
artifact digests are bounded protocol fields; caller-supplied destination paths are denied.

A code is machine-facing. Every code a client can surface must also have a bounded,
actionable sentence in its message map (for example
`app/packages/app/src/utils/connection-failure.ts` and the app launcher).
No raw error text, path, token or provider body ever reaches the user.
