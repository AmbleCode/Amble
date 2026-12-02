# Provider quick start

The free-AI surface composes `provider-information` through its public entry.
Hosted-model data use remains visible beside the existing setup choices, including
possible model improvement from submitted data. **About OpenCode** opens the
shared information sheet without enabling, installing or selecting anything.
The existing external-link helper owns official policy and license links.
See the [retention and validation record](../../../../../../docs/implementation/provider-notices-20261019.md).

## No entry point (2026-11-30)

The owner removed **Connect AI** from the model picker with the picker redesign. It was the only way
into this popup, so `ProviderQuickStart` and `ConnectAiSheet` (from `provider-setup`) have no
mounted caller. The code and its tests stay until the owner decides to give it a new entry point or
delete it. People connect providers in **Settings > AI & agents > Connections**, and the picker keeps
**add connection** inside automatic switching.

`index.tsx` is the public facade and exports `ProviderQuickStart` from `quick-start.tsx`.

`quick-start.tsx` reads the scoped provider snapshot and composes connection,
free-setup and recovery content from `surface.tsx` for the popup. Connections
remains reachable with existing models or an offline computer. In `model.ts`,
`connectAiModelState` derives ready, empty, loading and failed states from the
actual model rows and snapshot; `quick-start.tsx` supplies offline state.
Provider status alone does not prove a model is selectable.
Usable grouped local, remote or automatic-key model rows, ready selectable snapshot
models, and a ready managed provider suppress **Set up free AI**. Unresolved,
loading, failed and disconnected catalogs never establish that models are absent.
The chooser reports the relevant loading, failure or offline state instead.

Set up free AI requires daemon.manage, an advertised OpenCode entry and managed
installation support. Only the explicit action enables OpenCode. The existing
provider-setup sheet owns installation consent, cancellation, authentication and
catalog refresh. Dismissal, revocation, disconnect and host selection retire late
UI responses. No prompt is submitted by setup. Older hosts keep Connections.

`selection/index.ts` is the UI-free public entry used by the existing agent form
reducer. A fresh OpenCode-only form selects a tool-capable, zero-price Zen model:
Space Bunny when available, Big Pickle next, then reasoning/context preference.
Price metadata is required, including zero cache and extended-context prices.
Contributor models and other sources are ineligible. A second agent or model
source restores normal choice. An already resolved draft is retained; saved,
imported and manual selections always win. No preference is saved on inspection.
Existing model, mode, thinking, profile, shortcut and retry owners remain reachable.
Completing the explicit free-setup action selects the free model through the
injected draft selection owner, including when an unavailable provider was saved
previously. If another provider arrives during setup, normal selection remains.
When setup reports no free model, the surface explains that and offers a check or
connection instead of silently selecting a paid model.

Free availability is a catalog fact, not verified inference. The surface links
OpenCode's data policies. Tests use fake clients and themed browser rendering;
installed-device, live service and inference acceptance remain separate.

See the [implementation record](../../../../../../docs/implementation/model-picker-connect-ai-20261022.md)
for the entry that existed before.
