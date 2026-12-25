# App-run bug reports

Source first slice, October 17, 2026. RenderedAppViewer exposes **Report a
problem** for an existing hosted rendered-web preview. It captures that app,
opens the existing adaptive sheet, keeps editable reproduction/expected/actual
notes, and lets the person copy text or export a ZIP through the device's
existing browser save/Expo share owner. Nothing submits automatically.

## Ownership and facts

- openAppBugReport is a plain TypeScript form model with injected context,
  frame, activity, clipboard and archive-save ports. One model is mounted per
  open sheet. Closing/replacing the viewer retires it; late work cannot export
  into a new scope. The viewer retains only unsent text through a reconnect,
  scoped to the exact client, saved connection and public host identity. A
  reopened sheet offers explicit **Use previous notes**, requires a fresh
  capture, and never labels the previous image/context as the new session.
  Another connection/client/host key clears the local text. It owns no account,
  agent, workspace, provider or backend.
- The host creates a public random reference within its existing preview
  lease. Existing status admission checks the principal, exact target,
  expiry and live process before projecting it. The reference is not the
  lease token and cannot open anything.
- Capture reads context before and after the existing bounded frame operation.
  Export rechecks the same live lease. A changed reference discards the capture
  while retaining reproduction text. The visible viewer and capture share only
  an in-flight frame read, preventing competing transport readers.
- Context says **Build/content revision: unknown**. A running process or
  preview lease cannot prove an immutable build; development hot reload may
  change content in place. No Git revision, build hash, release ID or test
  result is inferred.
- App label and bounded platform/client-version/preview-viewport facts are
  client reported. Host timestamp/reference have host provenance. No serial
  number, account identity, source, DOM, URL query, cookies, storage or logs
  are collected. User-written notes and image pixels may contain private
  information; inspect or deselect them before explicit export.

## Compatibility and delivery

PreviewReportContextSchema is a passive, strict v1 schema shared by server and
app. Only the explicit report context operation opts in with
includeReportContext:true on the existing amble.preview.status wire request.
It uses its own short-lived control socket and the existing authority/lease;
there is no new RPC, grant, registry or admission-bound increase.
Ordinary status polling remains exactly unflagged, and the host returns the
exact legacy response shape without metadata to those callers. This preserves
the existing strict desktop status readers.

Old-host flag refusal and actual authorization denial are indistinguishable.
The report operation never retries unflagged or infers support from that denial,
and it never calls the ordinary viewer's failure callback. The report says
context/capture is unavailable and suggests updating the host or checking access;
ordinary state/frame operations remain independently usable. Missing, malformed
or future context in an otherwise successful reply is unavailable. Full
previous-release/native combinations still require their release gates.

ZIP contains generated report.json, report.md, and optional app.jpg
(at most 1 MiB); text fields are each bounded to 4,000 characters. Copy text
does not copy an image. The generic public archive saver retains the existing
review packet browser/Expo cleanup behavior and safe generated filenames;
saveReviewArchive keeps its existing name and error contract.

This slice does not add an inbox, upload endpoint, automatic agent message,
issue tracker, recording/replay system, report/retest backend or developer
attachment. Existing screenshot/crop/annotation, Safety **Report this app**,
downloads, authentication and app interaction stay with their existing owners.
Local Electron preview, native/simulator, mobile bridge and stream/video
surfaces are outside this entry point. Source/unit/browser evidence is not
installed or physical-device acceptance.

## Open-source reuse

Reuse the existing adapted transport foundation (its third-party portions
retain app/LICENSE, Apache-2.0 with third-party exceptions), current Amble
lease/frame authority, installed fflate 0.8.3 ZIP library and existing
form/themed controls, clipboard, browser and Expo save/share adapters. No new
dependency or third-party source copy is introduced. Amble-specific glue
provides the safe projection, run checks and explicit form/export flow;
upstream licensing does not make all Amble additions open source or establish
safety by itself.
