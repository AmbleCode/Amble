# Song activity controls

Import through `./runtime/index` explicitly: the parent Song feature already has
an unrelated `runtime.tsx` lifecycle module.

`createSongRuntimeModel` receives current host metadata, an authenticated request
port and the existing asynchronous device storage. It starts no request on
construction. `load()` reads the bounded saved intent; `refresh()` reads each
online capable host and retries only an earlier explicitly requested pending
change. `setPaused()` saves per-host intent and stable retry identities before
dispatch. Removed connections with pending intent remain visible as offline.

The model reports every selected computer independently. Offline and older peers
cannot acknowledge pause, persistence failure remains unconfirmed, and last known
data is preserved during recovery. A host acknowledgement inhibits future work;
its separately reported stopping/failed cleanup is not a claim that every native
effect has stopped. Resume allows new work and never replays interrupted effects.

`BotsRuntimeControls` uses the shared controls/theme and inherits retained-panel
activity. A hidden panel starts no refresh and its actions are disabled. The
component owns no polling timer. The screen owns host selection, exact request
transport, device storage, lifecycle and placement in Song settings. Global
Amble navigation and the four Song footer entries retain their existing owners.

`BotsPersonaStatus` composes the same stable `DotMascot` identity on specialist
landing, canonical chat and call surfaces. Supply `dotId`, `name` and exact
`targets: { hostId, agentIds }[]`; `compact` and `showName` control presentation.
The default adapter resolves device access before loading saved Song data and
validates each target against the saved specialist/host/agent/workspace link.
Current owner permission, client identity, connection epoch, canonical directory
readiness, turn/submission state and exact voice target supply observations.
Missing metadata stays unknown; an empty target list does not imply idle.

The read-only model owns a five-second visible status refresh and subscribes to
the existing canonical owners. Hidden panels remove the timer/subscriptions;
late results from a previous connection or scope cannot publish. No inference,
enrollment, model selection, audio, cancellation or task is started here. Paused
cleanup and unsaved changes remain explicit. The pure status view and injected
ports support fixtures; they do not replace the real host or voice owners.
The working mascot uses the existing Reanimated owner for the upstream two-second
bob; reduced motion, hidden panels and pause cancel the loop. Paused artwork dims
without changing its identity; the explicit status text carries its meaning.
