# Companion view interface

The public entry is `src/view/index.ts`: `createViewHtml`, `parseViewMessage`,
`ViewState`, `ViewAction`, and `ViewUpdate`. `media/view.js` and `media/view.css`
are local webview resources. `media/amble.svg` reuses the website logo path with
`currentColor` for the VS Code activity bar.

The composition owner generates a random nonce, passes `webview.cspSource` and
`webview.asWebviewUri` resource URIs to `createViewHtml`, limits local resource
roots to `media`, and passes every inbound message through `parseViewMessage`.
Enable scripts only for this local document. Keep the password in SecretStorage;
never project connection inputs, SDK objects, raw errors or secrets into state.

## Controller mapping

- `workspaces`, `agents`, `providers` use the safe DTO arrays from `contracts.ts`.
- `timeline` is the selected agent's `TimelineDto`; its `hasOlder` controls the
  older-history button. Clear it on a selection change. The view also refuses
  to render a timeline for a different agent.
- Permission controls derive only from the selected `AgentDto.permissions` and
  each `PermissionDto.actions`. Route `actionId` unchanged to the host's
  `respondToPermission(agentId, requestId, actionId)` after membership checks.
- Optional `models` provides the selected provider's safe model catalogue as
  input suggestions. Manual model ID entry is supported. `start.model` is the
  validated user entry; do not silently substitute a different model.
- `loadOlderHistory` carries `agentId`; check current selection and preserve the
  host's canonical timeline instead of constructing a second history.
- `sendResult` must carry the original `requestId` and `agentId`, including on
  denial and busy rejection. A successful result clears only the unchanged draft
  for that send; failure and late responses preserve later edits and selections.
- Safe `detail` reports refresh/operation failures even while online. Connection
  state is independently `connecting`, `online`, `offline`, `denied` or `error`.

Drafts stay in the retained webview's memory by agent or new workspace/provider
selection. Models stay in memory by provider. Only selection IDs are written to
VS Code webview state. Configure `retainContextWhenHidden` when composing the
provider to keep drafts across visibility changes; reloading/disposal ends this
in-memory lifetime. Do not persist conversation content as a workaround.

`hostScope` is an opaque target identity; it isolates message, new-model and
runtime-setting drafts when different hosts use the same agent/provider IDs.
Runtime controls send one strict `setAgentSetting` action at a time and retain
unsubmitted edits across ordinary history/state updates. The host adapter owns
supported choices, trust, active-agent checks and host confirmation. These
controls neither recreate an agent nor answer a provider permission request.

## Scoped evidence

Run `node --test src/view/tests/view.test.cjs` from the companion package, or
`node --test app/packages/vscode/src/view/tests/view.test.cjs` from the repository.
The harness uses the companion's pinned `playwright` **1.58.2**, its matching
prepared Chromium, and a mock VS Code bridge;
it never connects to an Amble host or invokes a provider. Standalone tooling can
invoke this command for `test:browser` without changing the shared app lockfile.
The companion's local `typescript` and `playwright` dependencies must be installed
from its standalone lockfile. The harness checks that `playwright` resolves inside
this package and is exactly 1.58.2; it does not depend on `@playwright/test` or the
shared app installation. Prepare the matching browser once with
`node node_modules/playwright/cli.js install chromium` from the companion package
if it is absent. The test performs no dependency/browser installation. Preserve
the same `PLAYWRIGHT_BROWSERS_PATH` for preparation and execution when using a
custom browser cache. No system-browser override is used.

Tests cover CSP, bounded allowlisted actions, arbitrary HTML rendered as text,
actual permission IDs, start/send/stop/refresh/older-history, pending duplicate
send prevention, per-agent drafts, late acknowledgements, error/offline/denied/
connecting and empty state. Screenshots in `tests/results` show native theme
variables at 280px and 1000px in dark and light themes, plus error and empty states
in both themes. Existing filenames retain dark evidence; `*-light.png` names
identify the additional light captures. These are mock browser evidence, not installed
extension or live SDK acceptance. The release ledger retains all attempts.

Host SDK authorization and provider cancellation remain with `src/host`.
Activation, extension controller, build/package and installed extension checks
remain with their assigned parent owner. The separate CLI publication record
is `docs/releases/history/2026-10-05-cli-npm-publication.md`; this view does not
publish or change `@amblecode/amble-studio`.
