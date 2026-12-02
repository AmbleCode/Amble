# Agent preview and Remote Desktop entries

Public entry: `index.ts`. `useAgentPreviewDesktopTargets` contributes the two
existing presentation owners to `agent-workflow-navigation`. Workspace composition
supplies exact host/workspace, current visible route/connection/principal authority,
project/native capability eligibility, desktop eligibility and the existing open
callbacks. An inactive or missing scope cannot invoke an owner; unavailable native
and desktop entries remain distinct.

Native opening uses the existing `openNativePreview()` callback with no arguments.
It opens native controls with `autoStart=false`; no native target, grant, build,
license acceptance, setup or simulator command enters this bridge. A native grant
does not enable the desktop target. App-only clients must never mount this
developer workflow registry.

`buildAgentDesktopChooserRoute` returns `/remote-desktop` with only `serverId`.
Composition uses that route, excluding `panelInstanceId`, `open`, `screenId`,
`sourceId` and retained panel handoff. The host-only route needs no project, repo
or agent and opens the existing chooser without auto-starting a saved stream.
Source choice, viewing, separate control consent, locks, OS permission, relay
allowance, teardown and revocation retain the current host/viewer owners.

The shared registry and authenticated broker own opaque discovery IDs, original
caller/workspace/client-generation affinity, disposal, connection changes and
outgoing results. This contributor adds no capture, input, start/stop or approval
API. A successful `open_workflow` result confirms presentation only; current
preview/desktop controls own actual lifecycle effects and their recovery.

Unit tests cover no-effect discovery, exact owner routing, unavailable/inactive
denial, native/desktop isolation, refusal/no retry and chooser-only routing.
The mounted browser suite covers callback updates, scope replacement and disposal.
Shared transport, integrated renderer, previous-peer and installed-device checks
remain separate evidence with the discovery/integration owner.
