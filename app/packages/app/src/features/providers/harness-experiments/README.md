# Experiments page

## Developer role (switch removed) - October 31, 2026

The Developer role is a native choice; the experiment switch is gone and
`useDeveloperRoleVisible` always returns true. A saved `developerRoleEnabled`
value is kept but no longer read. Host grants and policies remain enforced.

`index.ts` exposes `HarnessExperimentsSection` and
`AccountHandoffSetting`. Account handoff now renders in Settings > Appearance >
Detail level, not on the Experiments page. Token speed renders there too, from
`features/agent-session/agent-telemetry` (`AgentTelemetrySetting`).

The Experiments destination is listed only on development, profile and
`x.y.z-test[.n]` builds (`screens/settings/experiments-availability.ts`). Official
builds omit it from the rail and Settings search, and an existing `experiments`
link renders Overview. Saved experiment and device-local values are retained, so
a test build keeps the person's earlier choices.

> Experiments page. Bots and the Manager view are part of the app (owner decision 2026-11-15)
> and have no Experiments or Add-ons switch; saved `songEnabled` and `managerViewEnabled`
> values are retained and ignored. The Manager section is gone (no switches remain; saved
> `managerTaskModeEnabled` is retained and ignored). The adaptive-workflow section keeps the existing host and
> project directory owners for scope. Only the visible selected host acquires
> directory demand; hiding the panel releases it. Native providers, agent task modes
> and their saved drafts retain their existing owners.

The test harness controls start off. They require a connected, capable host and current Owner
access. `model.ts` validates the host's snapshot and binds responses to the exact
client/project/visibility generation. A save displays the last acknowledged setting
until the host confirms it. An uncertain save requires Refresh before another write.
Settings never initiate inference. The host enforces consent and runtime eligibility.

Hosts advertising `features.harnessExperimentSelection` offer one acknowledged
**Test harness** selector: Off, Adaptive source workflow or **Harness² optimization**.
Harness² is a separate experiment. It proposes two source layouts, checks source
coverage independently and combines supported improvements within reviewed profiles.
It changes source evidence presentation, with baseline fallback; this is not evidence
of answer-quality gains. Each project can have only one enabled test harness across
connections. A selection held by another connection disables the picker and directs
the person to turn it off there, then Refresh. Changing the current connection's
selection replaces its previous experiment through one host request. Earlier peers
retain the existing adaptive switch and show update guidance for Harness².

The UI discloses up to two additional model calls, the selected provider/model,
Plan permission mode, and interruption when opting out during an experimental turn.
Its bounded last report describes source retention checks, with no answer-quality
claim. Earlier peers lacking `features.harnessExperiments` get an unavailable control.

`model.test.ts` verifies async scope, default-off and failure behavior.
`section.browser.test.tsx` exercises the actual themed controls at desktop/compact
sizes, permission states, project changes, default-off harness selection, pending
confirmation, competing selections and occupied-project recovery. Its theme adapter
uses the real product components and tokens; full-app preview acceptance remains
separate. The full app test is
`e2e/browser/harness-experiments.spec.ts`. Implementation, retention and validation
limits: [record](../../../../../../docs/implementation/experimental-harness-adaptation-20261016.md).
Separate Harness² intake, project exclusivity and current evidence:
[implementation record](../../../../../../docs/implementation/harness2-experiment-20261020.md).

## Agent telemetry

`AgentTelemetrySetting` (Settings > Appearance > Detail level) owns the
device-local `agentTelemetryEnabled` switch, off by default. When enabled,
`AgentThroughputLabel` estimates output
tokens per second from assistant and reasoning text streamed during the current
or last turn and shows the result beside the agent ID in workspace tab tooltips.
It is a turn-average estimate for presentation, not provider-reported usage; it
turns off without changing agent work, stream state or host permissions.

## Account handoff messages

`AccountHandoffSetting` (Settings > Appearance > Detail level) uses the existing
device-local app-settings owner. `showAccountHandoffMessages` defaults to false;
it changes presentation
only. The public `presentation/index.ts` filters just host-marked account Fork
info notices before plugin/display projection in both saved and streaming rows.
Toggling restores those rows from unchanged canonical history. Warnings/errors
and unrelated notifications are never hidden. The switch is reachable from
Appearance in both Interface modes. Account switching, provider
eligibility, finite retries, host authorization and request attachments remain
with their existing server owners. Browser fixture evidence is separate from
installed/live-provider acceptance.

Successful account switches use ordinary info notification banners and remain
visible with this setting off. Automatic recovery instructions stay in the
host-private Fork context, leaving the original request and attachments intact.
See [the banner correction](../../../../../../docs/implementation/account-switch-banner-20261027.md).
