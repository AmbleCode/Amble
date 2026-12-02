# Error history

A local-first, durable, secret-safe record of failures across every launch category, grouped by
device, error code and project/workspace. It answers "what errors, on which device, at what time" without log hunting, and
is separate from `features/diagnostics/client-errors`, which is the in-memory crash/handoff path and is left
unchanged.

## Entry points

`index.ts` is the public entry. The narrow `record.ts` is imported directly by the low-level
emitters so the crash/startup paths do not pull the history UI into their import graph.

- `types.ts` — `DeviceErrorEntry`, `DeviceKind`, `ErrorSeverity`, `ErrorTransport`,
  `ErrorResolutionState` (`open | retrying | resolved | dismissed | superseded`), `ErrorAction`,
  filters, device groups and the authorized-scope shape.
- `catalogue.ts` — the bounded `code -> { severity, userMessage, allowedActions }` map. Every code
  the app can surface gets a user-safe sentence and at least one action. Transport codes reuse
  `describeConnectionFailure`; legacy codes are normalized with `diagnosticCodeFor`.
- `store.ts` — zustand store persisted with `createValidatedPersistStorage` + AsyncStorage under
  `amble-error-history-v1`. Bounded to 200 entries per device and 2000 total. Recording supersedes
  an earlier open entry with the same device/code/project/session. Invalid persisted data is
  cleared. Provides resolution changes, per-device and full clear, grouping and filters.
- `record.ts` — `recordDeviceError()`, the single recording entry. Derives the device id/label
  from an explicit value, the primed client id, or the host context; the app entry primes the
  client id from `getOrCreateClientId()`. Callers that know a project, session or authorized
  paired-client connection attach it through the same input; a `connectionId` becomes the
  `sessionId` when no explicit session id is supplied.
- `redact.ts` — reuses `redactAppDiagnosticReport` plus a token/URL stripper. Entry labels,
  messages and context values are sanitized; `formatErrorHistoryReport` is the copy/export text.
- `scope.ts` — `filterAuthorizedEntries`. With no scope the full history is returned; with a scope
  only entries whose project or session is authorized pass, and entries with neither fail closed.
- `authorization.ts` — `deriveAuthorizedScope` normalizes and de-duplicates the project/session
  ids a session already holds; `authorizedScopeFromConnections` derives the paired-client scope
  from its admitted app connections. Unreadable or empty authorization stays empty, so filtering
  fails closed rather than widening access.
- `grouping.ts` — groups authorized retained occurrences by device kind/id, diagnostic code,
  project and workspace. Session, transport, context, severity and resolution changes stay in
  the same issue. Sorts occurrences newest first, preferring the latest unresolved occurrence
  for the card so a resolved repeat cannot conceal unresolved work. Stable group keys preserve
  an open card when another repeat arrives. Counts describe issues, not occurrences.
- `error-history-section.tsx` — the Settings → Help & diagnostics surface. It renders recent
  issues as readable cards: a severity icon, the plain-language message, the device and actual
  local timestamp, a resolution status chip, and an expandable body with a guidance action,
  redacted copy, a "What to do next" step, collapsible technical details (code, local time,
  device, status, bounded context) and the resolution/dismiss/per-device-clear controls. The
  `All issues` / `Unresolved` quick filters are shortcuts over the resolution state;
  `Unresolved` omits `resolved`, `dismissed` and `superseded`. A Filters disclosure keeps the
  full device/code/date/status chips, and `Copy redacted` exports the filtered set. The
  card shows the number of saved occurrences. Opening it reveals paginated occurrence history,
  including resolved/superseded occurrences even in Unresolved. Each timestamp opens the existing
  details, guidance, copy and resolution controls. Date/status filters select matching issues;
  the expanded history retains their full authorized saved history. Group Copy includes that
  history, while toolbar Copy exports the filtered occurrences as before. Group resolve/dismiss
  updates its unresolved occurrences together in one store write; individual history actions
  affect only that occurrence, and prior resolved/dismissed history is preserved. Reopen opens
  the selected occurrence. Counts reflect the existing 200/device, 2000/total retention bounds,
  rather than claiming a lifetime total. The
  guidance action is instructions only: with an `onFollowUp` it delegates to the existing
  consumer, and without one it surfaces the guidance locally, never marking the issue
  retrying or resolved. Passing an `authorizedScope` turns it into the paired-client surface:
  it never exposes the full history, hides the clear controls and always applies the scope.
  A source note states whether the records are local to this device or limited to shared apps.
- `viewer-error-history.tsx` — `ViewerErrorHistorySection`. The app-only viewer entry composed in
  the native viewer home and the received-app screen; it derives the scope from the admitted app
  connections and always passes it, so an unauthorized or unknown session shows nothing.
  Its compact disclosure counts authorized issue groups, starts collapsed without unresolved
  issues and reveals newly recorded unresolved issues. The retained details preserve filters
  and history controls through collapse; no connection-health claim or wider export is added.

## Recorded emitters

`client-errors/capture.ts` (global failures attach `source`, `platform` and the bounded message,
because the in-memory crash list is emptied by a reload and a code alone is not actionable),
`client-errors/capture-host.tsx`, `plugins/surface-error-boundary.tsx`, `app-launcher/launch.ts`,
`app-preview/preview-errors.tsx`, `pair-device/pairing-failure.ts` and
`components/app-diagnostic-sheet.tsx` record at their existing failure points.
The paired-client preview model is the emitter that attaches an authorized `connectionId`: it
records open and live disconnect failures only after the bridge has returned that connection in
its admitted list. Host transport IDs and unmatched caller input remain unscoped.

## Secret safety

No access tokens, provider credentials or authorization/pairing URLs are stored or exported.
Context is bounded to eight keys and 200 characters per value and stripped of URL/token shapes on
record; copy/export runs the full diagnostics redaction including saved host secrets.

## Accessibility

Severity and resolution are always written as text, never colour alone. Every chip, action and
clear control has an accessible name and selected state.

## Limits

Installed-device acceptance and delivery to a running paired client are not established by the
unit checks. This change wires the paired-client view to the authorization it already holds; it
does not establish host-side collection or delivery from another device, so a paired client still
sees only failures recorded on that same device. Retry/re-grant/restart in Settings surface
guidance instead of executing the host operation, and opening that guidance never changes an
entry's resolution (it does not mark the issue retrying or resolved); the paired-client view
passes an `authorizedScope` and cannot export the full app diagnostics. There is no host-side
collection RPC or native crash interception. The per-device ring is source-level behavior, not
runtime-configurable.

## Tests

`grouping.test.ts`, `catalogue.test.ts`, `store.test.ts`, `record.test.ts`, `redact.test.ts`, `scope.test.ts`,
`authorization.test.ts`, `guidance.test.ts`, `error-history-section.test.tsx`,
`error-history-section.browser.test.tsx` and `viewer-error-history.test.tsx`
cover the catalogue shape and every-code-has-a-message, store bounds, persistence round-trip and
invalid-data clearing, resolution transitions, the filter matrix, secret redaction,
authorized-scope filtering and derivation, the guidance-action precedence, the unfiltered owner
vs scoped viewer rendering, the quick/advanced filters (including superseded omission), the
guidance-without-callback local action, the expanded issue interactions, the empty-scope
fail-closed case, and the per-entry session context attached from a connection id. The browser
suite exercises real cards, expansion, narrow phone width, enlarged text and focusable controls.

## Grouped Diagnostics retention map (2026-10-02)

| Existing capability                                         | Entry point after grouping                                              | Verification                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Unresolved / All and device/code/date/status filters        | Same toolbar, distinct issue counts                                     | Section unit/browser tests; store filter matrix                   |
| Repeated errors with changing sessions, routes and statuses | One issue card; click for saved occurrence history                      | 600-repeat regression, grouping and browser tests                 |
| Guidance and redacted copy                                  | Group card and individual history occurrences                           | Section and redaction tests                                       |
| Resolve, reopen, dismiss                                    | Group card for unresolved repeats; individual history controls retained | Section/store tests                                               |
| Per-device and full clear                                   | Existing owner controls; hidden for scoped viewers                      | Section/viewer tests                                              |
| Shared-app isolation                                        | Authorization before groups, counts, history, copy and actions          | Scoped grouping regression and existing scope/authorization tests |
| Persisted history and bounded retention                     | Same storage key/schema/ring, no data migration                         | Store persistence and 600-repeat retention regression             |

Validation details and environment limits are in
[`diagnostics-grouping-20261002.md`](../../../../../../../docs/implementation/diagnostics-grouping-20261002.md).
