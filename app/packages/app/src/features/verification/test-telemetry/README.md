# Local test sessions

Source preparation for a separate private 0.1.8-test union, October 16, 2026.
Not released or accepted on an installed device. Test and integration status is in
`docs/implementation/local-test-telemetry-20261016.md` and this worktree's ledger.

## Entry and lifetime

The existing `AppDiagnosticHost` composes the public `index.ts` only for the
existing development/profile flags or an exact `x.y.z-test[.number]` resolved
app version. Stable release versions, beta/RC versions and arbitrary strings do
not open the entry. No version or build configuration is changed by this slice.
The trusted app version is resolved by the existing installed/bundled owner.

Diagnostics offers **Local test session**. Opening it captures nothing. Explicit
Start begins a local session; Stop retains its snapshot; Export starts the
existing device-local save/share flow; Clear stops capture and removes its data.
Start new session explicitly replaces the previous session. Session data is
in memory only and starts off on app launch. Opening/closing either sheet retains
manual selections; capture can continue while navigating away from Diagnostics.
Closing Diagnostics unmounts the nested session presentation and any open
selector portals. Reopening Diagnostics requires explicitly opening Local test
session again. Only this presentation is reset; the model retains manual
selections, observations and explicitly started capture.
Root-owner disposal stops timers/frames, invalidates callbacks and exports, and
clears data. StrictMode's replacement lifetime starts off rather than resuming.

The panel is a view over the injected plain TypeScript model. Its fields use
existing SelectField/Button/SettingsSection/StatusBadge and compact geometry.
Export uses `device-file-save` through its public entry, with a fixed filename
and its `isActive` fence. A started download/share sheet is not proof of a saved
file. Failed export retains observations and offers retry, without raw errors.

## What it observes

- Manual observations choose one of 63 fixed workflow families, one fixed case
  category, and pass/fail/blocked/not-run/unsupported. The catalog is derived from
  the coordinator's October 16 inventory, including its deliberately dormant and
  platform-specific families; listing a family grants no capability. Each record
  has the local session and observation sequence for external device evidence.
  No free-text case name, identity or evidence path is accepted.
- Diagnostics collection records actual completion/partial/failure and monotonic
  duration through its existing owner. Off capture is inert. A collection still
  pending when capture stops is **unknown**, not canceled or successful. Both
  a timer-dispatched stop and a completion reaching the deadline before timer
  dispatch settle the still-pending observation this way. Duplicate or retired
  completion callbacks cannot settle it again. Both
  observer callback boundaries are caught so product success/errors are unchanged.
- Navigation records only a coarse fixed destination classification. It records
  the current destination at start and changes while recording; no path, host,
  project or route parameters are stored. This is not navigation latency.
- Visible client animation callbacks produce roughly five-second JS gap summaries.
  Long visible gaps up to 60 seconds remain measured. Invalid/longer gaps are
  counted as excluded, including windows without any measured gaps; zero samples
  in those windows means unavailable timing rather than measured smoothness.
  Hidden/resumed intervals rebase rather than becoming slow
  frames. Cancellation generations retire old callbacks. Unavailable RAF is
  explicit. These are JS callback gaps, not native presented frames, FPS or
  end-to-end input latency. CPU, RSS/private memory and remote metrics are absent
  in this slice, not zero.

Manual outcomes and automatic facts have different schema kinds and counts.
**Automatic events never establish a feature test pass.** A successful diagnostics
collection does not prove an app worked, and a manual pass remains an operator
judgment requiring separately retained evidence.

## Bounds, schema and authority

`recorder.ts` owns a 20-minute hard deadline, at most 2,000 retained observations,
512 KiB encoded export and 1 KiB per observation. A reserved envelope budget keeps
the whole report bounded. These are payload bounds, not a claim about process
RSS. Over-capacity records are dropped and counted; invalid schemas are rejected
and counted. Clock/observer faults and drops make the report explicitly incomplete.
At most 32 pending diagnostics observations are held. There is no replay,
persistence, auto-upload, background send or collection service.

`schema.ts` accepts exact flat shapes, fixed enums and finite bounded numbers.
Extra keys, symbols, accessors, foreign prototypes, nested contexts, unrecognized
workflow/outcome labels and invalid numbers fail before retention. All exported
strings are ASCII schema constants; there is no general message/context field.
No prompts, assistant/tool output, source/files, names/paths/URLs, raw exceptions,
commands/environment, credentials, host/project/agent/account IDs, consent data,
support logs, SDP or ICE data are accepted. Snapshots are immutable.

This feature performs no host RPC, remote metrics read, provider request,
capture/input grant, pairing change or permission change. Each device must
explicitly start its own capture. Existing Diagnostics still uses its established
authority and collection behavior; none of its text enters the telemetry export.
App-only routing and host authorization remain in their existing owners.

## Files and tests

| File                                           | Owner                                                                                                                                                                       |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog.ts`, `schema.ts`                      | Fixed workflow/case catalog, private-build gate, strict input parsing                                                                                                       |
| `recorder.ts`                                  | Bounded local records, monotonic timing, generation fencing, timer/disposal                                                                                                 |
| `model.ts`                                     | Form intent, manual validation, export state/fencing, safe diagnostics callback                                                                                             |
| `client-frames.ts`                             | Injected RAF/visibility owner and cleanup                                                                                                                                   |
| `diagnostics.tsx`                              | Existing router/visibility/device-save composition, model lifetime                                                                                                          |
| `panel.tsx`                                    | Controls and truthful inline states                                                                                                                                         |
| `*.test.ts`, `testing.ts`, `vitest.config.mts` | Pure deterministic owning suites; no host/browser/provider                                                                                                                  |
| `panel.browser.test.tsx`                       | Authored real RN-web controls at 1280 dark/390 light, disclosure/validation/export failure; run separately                                                                  |
| `diagnostics.browser.test.tsx`                 | Authored production host/store/facade plus real parent modal and SelectField/Combobox regression for parent-close/reopen; support collection and device saving are injected |

From repository root, only after release scheduling and memory admission:

```text
node app/node_modules/vitest/vitest.mjs run --config app/packages/app/src/features/verification/test-telemetry/vitest.config.mts
```

The pure suites also participate in ordinary App unit selection. The focused
config uses one worker and no app setup, Metro, browser or provider. After the
coordinator opens the heavier validation window, run the authored browser suite
through the ordinary App browser project, App/config types, architecture and
source provenance. No alternate timeout/assertion/security policy is introduced.

Browser fixture judgments use the real panel/model and injected save owner;
manual selection intent is injected in that test. The separate Diagnostics
browser regression uses real picker interactions and parent visibility wiring;
it is also unrun and replaces support-report collection with a real-modal fixture.
Full support Diagnostics integration, navigation/frame composition,
themes/settled geometry, installed Electron/native device save and physical
permission boundaries require integrated acceptance. Do not call those passed
from pure fixtures or unexecuted browser code.

Private-prerelease catalog/plugin compatibility is a separate QA prerequisite.
Teams' stable Amble range alone does not admit `0.1.8-test`; product requirements
retain the protocol's strict prerelease guard. This feature neither changes that
policy nor treats the catalog as automatically covered.
