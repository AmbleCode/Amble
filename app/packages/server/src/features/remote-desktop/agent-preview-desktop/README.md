# Agent preview and Remote Desktop guidance

`index.ts` exports `AGENT_PREVIEW_DESKTOP_GUIDANCE` for the common agent workflow
discovery/catalog owner. It describes the supported owner-mediated entry and the
exact direct-execution gap. It registers no lifecycle or operating-system input
tool and creates no listeners, timers, capture sessions or processes.

The client contributor at `app/src/features/remote-desktop/agent-preview-desktop` registers the
existing native controls and host-only desktop chooser with the shared workflow
registry. The authenticated broker, caller/workspace/client affinity, current
principal, capability negotiation and final-delivery fences remain with that
registry/transport. Native target/project admission, explicit native grants,
view/control, OS consent, source transport, revocation and teardown stay with
`native-app-preview`, `whole-desktop`, their existing SDK/session and viewer owners.

Direct `inspect/prepare/open/stop` capture lifecycle and native input are not
implemented by this presentation slice. `DesktopSessionController` requires the
real `SessionDelivery.currentSource`; `NativePreviewControlSession` similarly
binds controls to the originating authenticated source. The browser navigation
envelope supplies neither ownership contract. Calling those services with a
fabricated agent source would be incorrect. An agent may open the existing owner
UI, then report the concrete target, prerequisite, grant or owner action still
required. It must not report a live preview or successful input from that result.

No installed desktop, mixed-peer, physical-device, capture or live-provider
acceptance is implied by these source changes.
