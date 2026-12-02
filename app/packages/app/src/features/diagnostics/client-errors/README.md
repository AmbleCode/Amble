# Client errors

Collects errors that occur in the Amble client itself, then offers a one-click handoff
to a developer agent. This is separate from preview runtime errors
(`features/app-development/app-preview/preview-errors.tsx`), which belong to the app being previewed.

## Capture

`store.ts` owns a bounded in-memory list (50 entries, 4,000 characters per message and
stack). `captureClientError` records a source, a bounded diagnostic code, the formatted
message, an optional component stack and the host it relates to. Immediate repeats of the
same source/message are dropped within five seconds.

Sources and their owners:

- `render` — `RootErrorBoundary.componentDidCatch` (plus the component stack).
- `plugin` — `SurfaceErrorBoundary.componentDidCatch`.
- `global` — `installGlobalClientErrorCapture`, called once from the app entry. On web it
  listens for `error` and `unhandledrejection`; on native it wraps `ErrorUtils`'s global
  handler and still delegates to the previous handler so runtime behavior is unchanged.
- `connection` — `ClientErrorCaptureHost`, mounted once in the root layout. It records a
  connection failure once per failure code using only the bounded code and its
  plain-language sentence; raw transport text is never retained.

Global captures also record into the durable error history with `source`, `platform` and the
bounded failure message as context. Without it a persisted `CLIENT_UNHANDLED_ERROR` is a code
with no cause, and the in-memory list that holds the real message does not survive a reload.
`store.ts`'s `resolveClientErrorMessage` is shared by both paths so the two records describe the
same failure. The history store bounds each context value and strips URL/token shapes; the
`connection` emitter already attaches context this way.

Native fatal errors synchronously emit at most twelve numeric Hermes bundle locations
under `AmbleNativeFatal` before delegating to the existing handler. The location parser
never emits the error message, symbols, URLs or local paths, and bounds stack parsing.
This provides source-map coordinates even when native error reporting terminates before
asynchronous history storage completes. It does not intercept or suppress native failures.

Codes are client-local strings, not the legacy protocol catalog: `CLIENT_UNHANDLED_ERROR`,
`CLIENT_UNHANDLED_REJECTION`, `CLIENT_FATAL_ERROR`, `CLIENT_PLUGIN_SURFACE_FAILED`, or a
bounded code already present in the message/connection taxonomy.

## Report and handoff

`report.ts` formats collected entries for the diagnostics sheet and for an agent prompt.
`buildConnectionErrorEntry` builds the same bounded entry for a connection failure the
adapter has not recorded yet. `redactClientErrorReport` runs the existing diagnostics
redaction (saved host secrets, links, token-shaped values) before anything leaves the
device.

`handoff.ts` resolves the target:

- an agent has to be inside a granted project; app-only viewer sessions cannot send.
  When `server_info.permissions` is present, a session without `workspace.write` or
  `hub.execute` is refused with `not-permitted` instead of failing at the RPC.
- exactly one agent in the preferred workspace, or exactly one across the loaded
  workspaces for the host, receives the report directly.
- otherwise a prefilled draft tab opens in the preferred workspace so the user picks a
  model and target. The feature never guesses between several agents, and it never opens a
  draft in a workspace whose layout is not loaded.

`lazy.ts` is the narrow entry used by the crash fallback: it keeps the host runtime,
workspace stores and clipboard out of the fallback's import graph until the user acts.

## Surfaces

- `RootErrorFallback` (crash screen): Send to agent / Copy details with inline status.
  Unavailable targets copy the details instead.
- Settings → Diagnostics: the report includes a `Client errors` section, and the header
  offers Send to agent with the redacted diagnostics text as context.
- Workspace unreachable state: Send to agent, using collected host entries or a synthetic
  entry built from the current failure.
- `ClientErrorCaptureHost` records connection failures without a visible surface.

## Limits

Entries are not persisted: a full page reload or app restart empties the list, so a crash
that requires a hard reload is no longer available to send. Nothing is uploaded to a
host, relay or third party; the report leaves the device only when the user presses the
send or copy action. There is no host-side collection RPC, native crash interception, or
preview-error integration; those remain separate features. Memory limits and the dedupe
window are source-level behavior, not runtime-configurable.

## Tests

`store.test.ts`, `capture.test.ts`, `report.test.ts`, `handoff.test.ts` and
`redact.test.ts` cover capture bounds, dedupe, web/native hook installation and
delegation, report/prompt formatting, secret redaction, and the target selection/failure
table. `components/root-error-boundary.test.tsx` covers the crash surface.
Installed-device behavior, a real crash, and delivery to a running agent are not
established by these checks.
