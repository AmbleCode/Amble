# Two-computer acceptance runner

The qualification target follows the packaged Amble version in `amble-version.json`,
maintained by the existing release-version workflow. Readiness accepts only that
exact version and retains each host's actual handshake version in the report.
Unknown, offline and mismatched versions remain blocked, including historical
`0.1.3.5` and prereleases of a stable target. Previous-release compatibility is a
separate gate.
The historical private-build checklist is in
[`docs/releases/private-0135-cross-device-testing.md`](../../../../../../docs/releases/private-0135-cross-device-testing.md).

Settings → Diagnostics → **Two-computer checks → Run checks** starts a read-only
Mac ↔ Windows readiness check automatically. Choosing another computer starts a
fresh check. The summary counts only the nine readiness checks and leads with
**Ready for live checks** or **Needs attention**. Each computer shows version,
connection, workspace and provider results with specific recovery guidance.
The cards stack on narrow screens and the sheet height follows the window.
**Check again** reruns readiness; **Stop check** discards pending results.

Readiness reads each authenticated host's route, handshake version/platform,
authorized workspace/provider counts, and advertised desktop/remote-model features.
Workspace and provider reads have separate 12-second deadlines. A failed or timed-out
read stays unavailable; it is never counted as an empty list. The runner checks
client identity and generation again when both computers finish and discards old
selection results. It cannot cancel an RPC already in flight, but canceled/timed-out
workspace reads do not request another page.

**Advanced checks** retains the operator-run acceptance suite, installed build
identity, disposable workspace/model fixtures and device observations. Its nested
**Technical results** disclosure retains every status/code. Opening the automatic
check creates no agent and does not load live fixtures. Opening Advanced checks
loads its fixtures; live execution still requires explicit fixture approval.
Collapsing it keeps drafts and selections. Rechecking the same pair preserves
recorded observations, artifact identities and attempt history; changing the pair
starts a separate report. Copying the redacted report remains in the summary.

After a ready Mac/Windows pair matching the packaged version is observed, the operator chooses one workspace per execution host, explicitly confirms each is an approved disposable project, and chooses a model from that host's **ready** provider snapshot. The workspace list follows paginated authorized host results up to 1,000 entries and reports an incomplete list as unavailable. No project is chosen automatically. Remote-model cases appear only when the execution host's saved remote-provider binding maps an unambiguous provider/model to the other selected computer and that source computer's provider/model is ready in its own snapshot. In each disposable workspace, the operator prepares `amble-acceptance.txt` with one random, single-line 24–128 character marker. The runner reads only that fixed relative file through the execution host's authorized project-file gateway, then asks the remote model to read it and return the value. A remote-model pass requires the exact answer. The prompt never includes the expected value, and the report never includes the path or content. Each run rechecks the authenticated runtime client and generation of the execution host and configured model source. The host still enforces project and device grants.

Automated A→B and B→A cases use `createAgent`, `waitForFinish`, `fetchAgent`, `cancelAgent`, and (for duplicate protection) `sendAgentMessage` on the runtime-owned `DaemonClient`. The operator selects **directTcp** or **relay**; the execution connection must report that actual route before and after the run. Separate check ids retain both outcomes. This observes the controller's connection to the execution host; host-to-host LAN admission still has its own manual cases. Local dispatch prompts ask for one exact result without tool use; remote-model prompts ask for one file read. An accepted dispatch cannot pass: the same execution host must return a final idle agent and fetched agent whose ID, workspace ID, working directory, provider and model match the selected fixture, plus the expected result. Duplicate cases create twice with one host-owned idempotency key, require the same agent id, send one prompt, and verify the result and scope. Runs have request deadlines and a 90-second turn deadline. Each direction has a **Start cancellation turn** control that asks for a longer no-tools answer; press **Cancel active agent** after the host has created it. Cancellation passes only when the host had reported a running turn, accepted cancellation, then reported a stopped turn with no final answer or error. A turn that finishes first or has an ambiguous result stays blocked. A late creation after stopping a pending run is canceled on arrival. No unrestricted command RPC, permission grant, remote-model configuration change, or user-work reset is made.

The report records case status, timestamp, a report-local attempt ID, fixed evidence codes, authenticated host and workspace IDs, the scoped agent ID when created, last confirmed stage, and observed route before and after an automated run. It also records execution-host alias, **configured** model-source alias and a constrained provider/model identifier. The configured source is the binding observed when fixtures were refreshed; the remote-model result does not independently prove which source-side provider process answered. The separate `model-source-invocation-*` cases require operator inspection of source-side provider activity. Manual pass/fail/blocked/not-supported outcomes are labeled operator observations and require an 8–48 character opaque evidence record ID; keep the actual redacted device logs, captures or missing-fixture reason in that separate record, indexed by case and attempt ID and timestamp. Manual cases have no automatically verified stage or route. A bounded history retains repeated model combinations and both route attempts while each check shows its latest outcome. The report includes both hosts' server-info daemon versions and the local controller app version when available; it cannot observe the app version installed on the other computer. A/B installed artifact SHA-256 and CPU architecture are **operator supplied** and must be taken from the real installed builds; they are never inferred from the handshake. Export never copies endpoint, hostname, path, account, token, raw agent message or raw error fields. Path-shaped provider/model identifiers are omitted; user-defined identifiers that pass the character filter still need operator review before sharing. Map omitted IDs to case ID and time in the separate evidence record. Cases without evidence stay `not-run`/`not-supported`. A readiness pass is not release acceptance.

The model choice offers a filter so a remote provider remains reachable behind a long local
catalog. The dropdown also has a bounded scroll area. Readiness and dispatch use the same
runtime connection: when the client transport does not expose a route, the active connection
route is accepted only while its client identity, generation and online status still match.
On hosts advertising `hostRemoteAccessPolicy`, agent creation carries explicit
`crossHostOrchestration` intent; older hosts retain the previous request shape. Cancellation
remains blocked unless the final and fetched states are idle, scoped to the selected agent,
and free of errors and answers. The blocked code distinguishes a missing final state, scope
mismatch, non-idle state, error or returned answer without exporting raw host text.

## Source fixture checks

The `lending-*` cases use the same operator evidence path as the other manual
cases in both directions. A is the lender in `*-A-on-B`; B is the lender in
`*-B-on-A`. These controls do not launch a provider or change a grant.

Run the fixture commands from `app/packages/app`:

```text
node --experimental-strip-types --test src/features/verification/two-machine-acceptance/acceptance.node-test.mjs
npx vitest run --configLoader runner --config src/features/verification/two-machine-acceptance/vitest.acceptance.config.mts
npx vitest run --project browser src/features/verification/two-machine-acceptance/panel.browser.test.tsx
```

Run `npm run typecheck --workspace=@getpaseo/app` from `app`.

The dedicated Node and Vitest fixtures cover completion versus dispatch, result
failure, timeout/cancel, stale host generation, duplicate idempotency, remote-model
fixture mapping, constrained file challenge and redaction without launching a
provider or user project. Readiness fixtures also verify deadline cleanup, offline
RPC avoidance, and a connection changing while the other computer is pending.
The browser test uses the standard Vitest/Playwright project, real React Native Web
controls and theme tokens (dark at 1280 px, light at 390 px and
320 × 568). Host responses, native theming and clipboard writes are fixtures.
It checks automatic execution, progress, cancellation, changed selection, offline
recovery, long names, retained drafts/evidence, manual validation and redacted
export without creating an agent. Current validation and workflow retention are
recorded in [the implementation handoff](../../../../../../docs/implementation/two-computer-checks-20260930.md).
Browser evidence does not replace installed-device acceptance.
The standard browser project stubs Lucide icons; screenshots verify layout and
themed controls, but do not establish actual icon or native-sheet rendering.

## Installed-device procedure

1. Install the user's Mac and Windows builds. Confirm the **installed** and authenticated handshake version on both exactly matches the panel's packaged qualification target. Record each artifact SHA-256, OS and CPU architecture from the real artifact/device. If handshake version differs, keep the case blocked until exact version identity is reviewed.
2. Confirm Amble works out of the box without a separately installed test tool or desktop gateway. Docker is permitted only for container-based capability. Record provider sign-in and OS screen/input permission prompts separately. Do not claim desktop readiness from an advertised feature flag.
3. Pair/authenticate each direction without deleting saved connections. Observe actual relay and `directTcp` routes on the physical LAN, then relay fallback and later LAN recovery. An alias, local-looking address or tailnet alone is not proof.
4. Use only explicitly approved disposable projects on both hosts. Put a random marker in each project's `amble-acceptance.txt` before the run. In the panel, check readiness, enter actual artifact hashes/architectures, refresh fixtures, choose workspaces/models, and confirm disposable scope. Select the observed direct TCP or relay route and run dispatch, remote-model and duplicate cases on each available route. For each cancellation case, start its dedicated turn and press **Cancel active agent** once the button says the agent is active; if the turn already finished, record blocked and repeat with a fresh attempt. Capture the agent's execution host, project scope and result in the redacted report. The marker case verifies file read from the execution project through the configured remote-model route; it does not prove source-side invocation by itself and does not verify file edit, remote terminal, file creation or MCP.
5. On the configured model-source computer, inspect provider activity for each remote-model run at the report timestamp. Match its provider/model, request and result with the execution host's case; retain redacted source-side logs or captures. Mark the `model-source-invocation-*` case only after that observation. A saved binding or ready provider snapshot is insufficient.
6. Use the manual case controls on the installed pair for native desktop start/view/input/stop/reconnect/revocation; interactive app previews and revocation; app-only/unapproved-project/expired-auth denials; offline peer; unavailable model; visible progress and one delivered result in each direction; reconnect result delivery and route cases. Keep redacted device logs or captures for each observed case in one evidence record, enter its opaque ID in the panel, and index observations by exported case ID and timestamp. Record **pass** only after the stated observation, **fail** for a real regression, **blocked** for missing fixture, or **not-supported** for a platform capability absent from that installed artifact. Negative cases must be denied by the host, not hidden by UI.
7. Copy and inspect the redacted JSON before sharing, then keep device-side logs/hashes in the operator evidence record. The panel's operator attestations do not synthesize API proof. Previous-release compatibility remains a separate gate.

## Evidence to keep with the installed run

For Developer lending in each direction, record the pairing role, lender's
models policy and exact grant, then use a lent model in a disposable borrower
project. Match source-side inference with borrower-side file work. Request an
unlisted model and record the host's `REMOTE_MODEL_DENIED`. Hold requests open
across sessions of the same principal to reach its concurrent limit
(`REMOTE_MODEL_BUSY`). Use a small daily allowance, record the lender's local
date, then check that the next admission returns `REMOTE_MODEL_LIMIT_REACHED`
to a capable client. In separate fresh turns, remove the grant and revoke the
pairing mid-request; record cancellation and later denial. Record the actual
borrower-visible result for each attempt. Restore the original policy and
grant from the owner's saved settings after the disposable run. Keep prompts,
file contents and credentials out of the exported report.

Use the exported case ID, timestamp, A/B role and opaque evidence record ID to match each observation with redacted device evidence. Keep raw addresses, paths, tokens, account identifiers and marker contents out of the exported report.

| Cases                                   | Required device evidence before an operator pass                                                                                                                                                                                                                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build identity and out-of-box operation | Installed artifact filenames and SHA-256 values; actual OS/CPU architecture; startup without an external SDK, test tool, RDP server, gateway or input helper. Record Docker use only for container-backed capabilities and record OS permission/provider sign-in prompts separately.                             |
| Dispatch and duplicate                  | Selected execution host's agent ID in local device evidence; approved workspace, directory, provider and model; running and final states; exact returned marker; two create requests yielding one ID for duplicate. The runner verifies the snapshot fields and result through that host's authenticated client. |
| Remote model                            | Execution-host file marker result and its saved source binding in the report; matching source-host provider/model invocation and completion in source-side redacted activity. If source-side activity cannot be inspected, leave `model-source-invocation-*` blocked.                                            |
| Cancellation and reconnect              | Running agent before cancellation, accepted cancel request, stopped state with no completed answer; connection loss/recovery timestamps; exactly one delivered result after reconnect. A completed turn or missing final state is blocked.                                                                       |
| Routes and pairing                      | Role/grant, pre/post route kind from both relevant connection owners, physical-LAN admission and relay fallback/recovery timestamps. Controller-to-execution `directTcp` alone does not prove host-to-host LAN.                                                                                                  |
| Native desktop and app preview          | Target/source device, permission prompt and grant, authenticated session start, visible frames, authorized input response, stop/reconnect and revocation denial. Capture app-preview interaction on the paired client, not only a host-local URL.                                                                |
| Denials and failure recovery            | The attempted scope and host denial code for app-only, unapproved project, revoked grant and expired authentication; offline and unavailable-model outcomes; proof that stale selection did not update the newly selected host. Do not attempt a negative test against non-disposable user work.                 |

An operator **blocked** entry means the fixture, source-side telemetry or required device evidence was unavailable. **Not supported** means the installed artifact lacks that platform capability; a missing permission or failed call is not “not supported.”

## Live acceptance still required

### Previous-release model compatibility

This is a separate installed gate; it never changes the runner's exact packaged
qualification target. Use separate installed builds and evidence after
the release window. For a **v0.1.3 borrower / new lender**, retain an
authenticated Developer pairing and granted model. Check that the old client
discovers and uses only the granted model, cannot register an execution route
on the lender, and receives legacy `REMOTE_MODEL_DENIED` at the daily limit.
Observe source activity and cancellation after grant removal or pairing
revocation. For a **new borrower / v0.1.3 lender**, confirm the old host lacks
the `modelLending` flag, the new app keeps the old sharing card and makes no
new lending get/set/activity/stop RPCs, and the existing source path still
works under that host's policy. Keep the app connected to both hosts. Record
installed versions and hashes, roles, route, source invocation, outcome and
redacted device evidence. Schema and simulated capability fixtures alone do
not pass either installed gate.

The current run includes four authenticated LAN route cases:

- `lan-route-owner-A-to-B`
- `lan-route-owner-B-to-A`
- `lan-route-developer-A-to-B`
- `lan-route-developer-B-to-A`

For each case, begin on the encrypted relay, complete authenticated admission, disconnect, and
reconnect without re-pairing. Verify the observed transport becomes `directTcp` on the physical
LAN; a local-looking label or shared tailnet alone is not evidence. Run the developer cases with
a project-scoped record and prove the approved project still works while an unapproved project
and `daemon.manage` remain denied. Route learning must not broaden authority. Then make the
learned endpoint unavailable and run `lan-relay-reconnect`: verify bounded relay fallback, restore
LAN reachability, and verify a later reconnect returns to `directTcp`. Record timestamps,
before/after route kinds, and redacted admission scope without exporting addresses, credentials,
public keys, or relay endpoints.

Use the user's macOS and Windows machines on the _same_ candidate matching the panel's packaged target. The user is producing both builds; do not rebuild or install them as part of this preparation. Record each installed artifact hash, OS, CPU architecture and device grant in the operator's acceptance record. The current server-info handshake reports OS and version, but not architecture or artifact hash, so those cannot be inferred by this panel. Record macOS screen-recording/input permissions and Windows desktop target/input readiness separately. Select explicitly approved disposable workspaces and available model/provider combinations. Preserve the user's saved pairings and work. Keep direct LAN and relay evidence separate, and record actual route and execution host rather than an intended route. Test Mac→Windows and Windows→Mac with each machine in controller, execution-host and configured model-source roles: desktop start, view, authorized input, stop, reconnect and revocation; cross-host dispatch, result, cancel and duplicate protection; and remote model execution against the other host's approved project. Capture negative cases for app-only, unapproved project, revoked access, offline peer, unavailable model, expired authentication and stale selection. Every case needs a timestamp, outcome (`pass`, `fail`, `blocked` or `not-supported`) and redacted evidence. A process start or accepted dispatch alone is insufficient. Native desktop capture and input remain `not-supported` only when the relevant installed platform payload lacks that capability; an advertised flag alone is no pass.

Existing owners and harnesses: `features/cross-host/cross-host-orchestration` dispatches agents and refreshes results; `features/remote-desktop/whole-desktop` owns view/input lifecycle; `features/remote-routes/remote-access` owns host admission and route observation; `client/src/owner-routing`, `server/features/models/remote-models` and `server/features/models/model-lending` own remote provider execution and Developer lending authority. Reuse their tests and authorization boundaries when building the live runner. Remote model tools can list/read, edit and create files through the execution host's project gateway; remote terminal and MCP remain unsupported. Native desktop capture/input packaging remains a separate release dependency. Historical v0.1.3.5 acceptance does not establish current qualification. Previous-release compatibility must be checked separately.
