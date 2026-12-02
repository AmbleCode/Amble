# Provider setup

## Provider information (2026-10-19)

OpenCode setup shows the shared hosted-model data notice and **About OpenCode**
before installation or Done. Named connections resolve through the existing
installation-provider identity. Opening or dismissing About preserves the setup
sheet, loaded models and explicit installation action. Other providers keep their
existing setup presentation. See the [retention and validation record](../../../../../../docs/implementation/provider-notices-20261019.md).

## Saved connections and supported tool versions (2026-10-18)

Named connections keep their own ID for setup, native authentication, activation
and model refresh. Installation resolves the shared CLI from `cliAccountSource`
or the reviewed `directKeySource` metadata. Connections may supply the known
`installationProvider` while a newly saved profile is absent from the snapshot;
display names and opaque ID prefixes never select an installer. The install hero
names that CLI while the sheet heading retains the saved connection name.

The same `use-installation.ts` owner handles local desktop IPC and the selected
remote host's optional installation RPC. Only **Install and continue** starts
installation. Progress, cancellation, fresh setup checks, late-response fencing
and older-host or unsupported-recipe guidance keep their existing owners.
Installation always uses the selected host's current reviewed, integrity-pinned
recipe for the latest version supported by that host. Connections never supplies
a package version or chooses an unreviewed registry release. An older installed
host must update Amble to receive newer supported recipes.

Retention and source-validation evidence are recorded in
[the Connections installation record](../../../../../../docs/implementation/connections-tool-install-20261018.md).

## OpenCode npm consent (2026-10-17)

Managed OpenCode setup asks **Install npm and OpenCode?** before the existing
**Install and continue** action. It explains that Node.js includes npm, that both
are checked before npm installs OpenCode, and that the tools stay in Amble's private
storage on the selected computer. The header **X** closes without installing. Existing
OpenCode installations keep their setup/model checks without another install
prompt. The host installer owns the private runtime and ordered prerequisite
checks; no system npm install or global PATH change is needed. Amble-created
terminals append the managed runtime and launcher directories to their own PATH
(see the provider-install README). Other providers,
manual setup, cancellation, errors and host authority retain their existing owners.

Source checks and installed-acceptance limits are recorded in
[the npm consent record](../../../../../../docs/implementation/free-ai-npm-consent-20261017.md).

## First-install readiness (2026-10-17)

Installation completion uses `checkAfterInstallation` in `index.tsx`. If an older
setup or catalog check is pending, it retains one fresh check and runs it after
that request settles. Completion cannot be consumed by the existing overlap guard.
Closing setup or changing hosts retires queued checks through the current session
and epoch guards. Failed checks retain their recovery and cannot use cached models
as proof of readiness. OpenCode can still be starting when that first check runs,
so after an OpenCode installation completes the sheet re-checks its models for up to
90 seconds (1 s, 1.5 s, then every 2 s) and shows "Starting OpenCode…" instead of the
recovery buttons. This post-install start-up window is the only background probing:
it stops on success, a no-account or authentication error, a lost connection, close or
a provider change, and then the manual **Check again** and **Restart host** actions
return. Ready providers and genuinely failed checks do not probe in the background.
The setup sheet reaches loaded models and **Done** through
its existing refresh owner, without an automatic host restart. Source regressions,
real isolated Windows installation evidence and remaining installed-device limits
are in the [first-install record](../../../../../../docs/implementation/opencode-first-install-20261017.md).

Connections may supply the optional `onAuthenticated` callback. The sheet awaits
it after installed/authenticated/idle proof and before model refresh. For an inactive
Codex or Claude account, its owner verifies, enables and checks fresh models with rollback.
This avoids requiring a disabled profile's catalog before enabling it. Existing
callers retain their completion/selection behavior.

`index.tsx` composes the setup sheet with the connected host's setup RPC and existing
provider snapshot refresh. `content.tsx` renders the three stages and themed controls.
Settings opens setup after enabling or adding a provider. Onboarding checks the host
first and opens this sheet only when installation, sign-in or models need attention.
The optional `onReady` completion saves the caller's selection before Done dismisses;
failed saves stay retryable. Incomplete setup dismisses through the existing
sheet/header **Close** without selecting a provider. Turning a provider off does not launch setup.

`LocalModelHelp` exposes one **Local models** button in agent onboarding and host
Providers settings. On capable hosts it opens model management, with the optional
five-step guide available inside through **Setup guide**. Older hosts open the guide
directly. Closing the guide returns to the still-open catalog, preserving its drafts.
The guide offers Ollama, LM Studio and llama.cpp paths with numbered instructions,
copyable commands and screenshots extracted from the successful September 20 macOS
walkthroughs. `local-model-guide-data.ts` owns the steps;
`local-model-screenshots.ts` maps the bundled assets, with captions and accessible
image descriptions. Every Amble screenshot retains the full window. LM Studio has
written vendor instructions only because launch failed on the recording machine.

The current Settings entry is **AI & agents → Providers → Local models**;
older screenshots show Providers directly in Settings. `agentSoftware` is the
internal tab key, not its visible label. `AgentSoftwareSection` mounts `LocalModelHelp`.
The primary connection route is
**Add Local Model → Add → Use Model**; llama.cpp uses
**Connect to a local server → Test Connection**. The selectable/copyable OpenCode
configuration remains behind **Manual configuration (advanced)** for older hosts.
Navigation stays outside the scrolling content, and each step resets scroll position.
Links and clipboard actions use the existing helpers. Source timestamps, transforms
and image hashes are in `assets/README.md` and `assets/provenance.json`.

`LocalModelHelp` takes the host's `serverId`. When that host advertises
`server_info.features.localModelSetup`, step one also shows an "On this computer"
checklist from `client.inspectLocalModel(...)`: runner installed, runner running, a
model downloaded, and the agent step left manual because Amble cannot see an agent's
config. Each item shows its status and **Show me how**, which jumps to the step
that explains it. Ollama is installed by the user from its official site; the guide
never invokes an install recipe, including one advertised by an older host. It does not change configuration or
marks a provider ready. The Ollama and LM Studio checklist remains capability-gated. llama.cpp is a static instructional route and never sends an unsupported runner value to setup RPCs. On an older host the guide is static. Each step owns a fresh sheet-aware scroll view so long instructions do not leave the
next step scrolled out of view. The desktop dialog fits the current step's content,
up to the shared modal height limit; longer steps scroll within that limit. The guide
does not reserve a fixed fraction of the desktop window. Runner setup and real inference remain separate from
guide completion. The public beginner overview lives at `/docs/local-models.html`; the standalone installation article is `/blog/install-open-models-on-your-pc.html`.

Guide validation (2026-09-13): its unit cases plus provider setup, onboarding and
Providers settings total 47 passing cases. Two Chromium cases cover both runner
paths at 320 and 640 px, step scroll reset, configuration copying and closing.
Integration's full App types04 passed and is reused. Logs and captures are recorded
in the root `output/local-model-guide/` evidence directory; real runner installation
and inference were not exercised. The host-detected checklist and refusal of the
old one-tap install are covered by unit cases against a mocked host.

Missing baseline providers on the local desktop show an explicit Install and continue
prompt. Its footer shows one primary action: Install and continue, replaced by
Check again after a failure. The header X is the dismissal action.
The public desktop bridge prepares a fixed provider recipe, reports progress,
and offers cancellation. The private `use-installation.ts` hook polls bounded native
status and resumes checks after installation; host changes and dismissal retire late
responses. Nothing is installed on inspection or header dismissal. The sheet displays only
the current install, sign-in or model stage. Remote hosts and unreviewed catalog
installers retain their official setup route: a registered catalog provider with no
reviewed recipe that cannot load its models shows its official setup prompt instead
of a host restart, because restarting cannot install its agent. See the desktop
provider-install README for the execution and configuration boundary.

The installation control uses trusted desktop IPC for a same-machine daemon and
the optional host-owned `providerInstallation` RPC for a selected remote daemon.
Both preserve the setup sheet's explicit Install action, progress/cancel state and
subsequent sign-in flow. An older remote host without that feature keeps its
existing manual/missing-binary guidance.

Supported signed-out CLIs
start their real browser login on the host, then check completion automatically once
per second after each preceding check settles. Checks never overlap. The client
stops after a bounded deadline, on a failed check or on closing setup. Credentials
are detected even if the host login process has not yet exited. Authenticated providers
refresh their catalog before showing readiness; failed refreshes cannot validate cached
models. Providers without an auth adapter retain unknown authentication status;
loading models does not prove sign-in. The host feature README documents that boundary.

A failed/empty model refresh shows **Check again** and **Restart host to reload
models** in one horizontal row, with labels wrapping on narrow surfaces. Restart
keeps its explicit confirmation explaining interruption. `index.tsx` reuses
`runtime/host-lifecycle.ts` to wait for a different ready worker PID on the same
host, then automatically rechecks setup and
refreshes that provider's catalog. A connection loss or timeout can lose the restart
acknowledgement; replacement-worker observation still confirms completion. Closing
or switching hosts aborts the wait and retires late restart results. Closing also
cancels login; late results cannot reopen login or update a different host's setup.
Settings/CLI unit tests cover enable/disable routing, installation, sign-in, refresh,
restart confirmation, cancellation and authorization. Desktop browser checks use the
actual `AdaptiveModalSheet`. Compact browser checks use the real header and content
independently because the shared Vitest runner stubs Gorhom's native modal; they do
not establish physical native-sheet acceptance.

The **Local Models** entry beside this guide (provider settings and agent onboarding)
opens `features/models/local-models` on capable hosts; the model selector itself carries no
entry. It discovers models, saves existing OpenCode-derived profiles and selects them
using normal preferences. The illustrated guide remains under **Setup guide** inside
the catalog. Its static agent-configuration instructions are a fallback; successful
discovery no longer requires copying that configuration. See the local-models README for
state, networking ownership and validation limits.

Screenshot guide validation (2026-09-20): 9 unit and 4 Chromium browser cases pass,
including all three runners, actual image loading, 320/640px content and short/tall
desktop dialogs. App/desktop types, scoped lint and desktop web export pass. See
`docs/implementation/local-model-tutorials-20260920.md` for evidence and the unrelated
root verification failures. This reuses successful recorded inference; no new
physical-device or LM Studio inference claim is made.

Beginner presentation (2026-09-29): every step has a short purpose, with numbered
instructions, an accessible five-step progress indicator and conditional checks
that explain when to continue. Next and Close guide use the existing primary
button; the footer names the next step without clipping the hint. Runner choice,
Back navigation, screenshot captions, copy/error feedback, official links, the
advanced configuration disclosure and the host checklist keep their existing
owners. The guide still does not install a runner or assert provider readiness.

## Connect AI sheet (no entry point since 2026-11-30)

`index.tsx` exports the controlled `ConnectAiSheet` alongside `ProviderSetupSheet`,
`LocalModelHelp` and `guidedModelSelectionReady`. Its only caller was **Connect AI** in the model
picker, which the owner removed with the picker redesign, so the sheet is not mounted anywhere. See
the [quick-start facade](../provider-quick-start/README.md). Accounts and setup are reached in
**Settings > AI & agents > Connections**; the sheet renders only the connection and free-setup
content, and the caller keeps draft and model selection.

## Completed model list (2026-10-17)

Completed setup shows a model count, the selected provider's loaded model labels
(falling back to model IDs), and **Done**. `index.tsx` supplies `loadedModels` only
from that provider's ready snapshot. Readiness still requires installation, idle
login, authentication not required, a successful refresh and a nonempty model list;
cached models cannot make a failed refresh ready. Unknown authentication remains
unknown. The completed view replaces the installation hero, unknown-account prose
and **Provider setup instructions** button with the actual model list.

`content.tsx` uses the shared sheet-aware scroll view for the list, bounded to 40%
of the viewport height. `index.tsx` disables outer-sheet scrolling only when ready,
so the model list owns scrolling and **Done** remains outside it. Other stages keep
their existing sheet scrolling.

| Existing behavior                      | Retained entry point or owner                                                                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Installation and manual setup guidance | The incomplete install stage and official setup prompt in `content.tsx`, with execution owned by `use-installation.ts` and the host.                                                                          |
| Sign-in and device challenges          | The sign-in stage and `DeviceChallenge` in `content.tsx`; `index.tsx` owns checks, cancellation and late-result fencing.                                                                                      |
| Failed or empty model refresh          | Check again and the existing host-restart confirmation; the shared lifecycle owner confirms replacement before automatic setup/catalog checks. Unreviewed catalog installers keep their official setup route. |
| Save selection and close               | **Done** calls the existing `index.tsx` completion owner, which awaits `onReady` before dismissal and keeps failed saves retryable.                                                                           |

Validation: 74 focused unit cases and 9 Chromium browser cases pass, along with
the architecture gate. Coverage includes selected-provider labels and ID fallback,
authenticated and unknown states, instruction-button removal, cached-failure
gating, scrolling, long labels, **Done** and restart/recheck retirement. Desktop
checks exercise the actual sheet; compact checks exercise its header/content with
the native modal stubbed. Final desktop, narrow dark and enlarged-text light
captures were inspected. Physical native-sheet acceptance remains unverified.
Existing aggregate App/config/Desktop type errors and unrelated source-provenance
mismatches remain open. Attempts and limits are in the root release test ledger;
logs and captures are in `output/provider-setup-model-list-20261017/`.

## Installation failure recovery (2026-10-17)

`use-installation.ts` uses the selected host's code to classify failures and
displays its fixed description. `install-request-failure.ts` gives known busy, unavailable and authorization
rejections their own recovery; other failed status/start/cancel requests explain
which result could not be confirmed. A lost start or cancel acknowledgement does
not imply that installation stopped. A recovered status read clears its transport
error; mutation uncertainty remains until status confirms active or completed work,
or another explicit action resolves it. Host/provider changes still retire late
responses through the existing hook lifetime.

The header has a question-mark **Installation instructions** action beside the X
when the host or catalog supplies its official URL. Its tooltip identifies the
action; clicking opens that URL. No instructions button is repeated in the body.
Opening guidance performs no installation. Error text is selectable and has readable
line spacing. Owner clarification: show only the description and recovery step;
installation codes stay internal and are not appended to the visible error.
An explicit **Check again** checks setup without starting another installation.
Successful checks retire the acknowledged failure: a detected provider advances
through existing sign-in/model setup; a still-missing provider returns to explicit
**Install and continue** consent. New installation attempts reset acknowledgement,
and new job failures remain visible. **Not now** is removed; the X closes without
selecting an unfinished provider. Progress/cancel, sign-in and model readiness keep
their existing owners and guards. See the [error record](../../../../../../docs/implementation/provider-install-errors-20261017.md)
for retained entry points and validation limits. Final setup/hook and Chromium
runs pass 72 and 20 cases with no recorded input drift; installed-device and live
network acceptance remain separate.

The integrated successor retains unknown install/cancel outcomes through failed status polls. The existing local/remote uncertainty controls remain alongside the explicit successful-recheck acknowledgement behavior.
