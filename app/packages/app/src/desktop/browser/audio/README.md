# Chromium tab audio

`index.ts` exposes the tab audio control and guest audio binding. Ordinary browser
tabs in Electron offer Mute tab / Unmute tab with speaker icons. Studio, native
previews, plain web and other panel types do not offer this action.

The browser store owns per-tab `audioMuted`; old records default to false. State
survives navigation, reload and the existing browser/layout persistence. The
resident webview owner binds the store to Chromium's `setAudioMuted` after
`dom-ready`, reapplies it for replacement guests and disposes the subscription
when removing the guest. Parked tabs remain controllable.

The workspace composes the control through its shared menu builder and context
menu item. Existing tab actions and guest/host authority retain their owners.
No main/preload IPC, shared protocol or native preview control is added.

Verification: browser store and workspace tab-menu unit suites, i18n resources,
the adjacent themed browser suite and resident-webview browser tests. Browser
tests use the real menu/icons and a native guest API substitute; installed
Electron playback acceptance remains separate. See the
[implementation record](../../../../../../../docs/implementation/chromium-tab-audio-20261016.md).
