# Agent workflow navigation

`index.ts` exports `useAgentWorkflowTarget`, the pure registry factory and the
connection-owned command handler. The registry contains presentation callbacks
only; registrations own disposal. Current scope includes computer, workspace and
optional exact agent. Hook identity also includes kind/title so a message change
cannot retarget a disclosed Undo before effect cleanup.

The existing browser transport negotiates `list_workflow_targets` and
`open_workflow` only after `server_info.features.agentWorkflowNavigation` and
explicit `workspace.write`. First handshakes retain legacy browser commands;
older hosts do not receive either new command. Disconnect retires the handler
and its disclosure cache. Each connection requires fresh exact-target discovery.

Workspace composition mounts existing Publish, native preview, Remote Desktop
and Files owners. Share/Review/Undo compose their existing owners through separate
contributors. Opening a target accepts no source, path, destination, approval or
execution parameters. Remote Desktop uses only the existing host-only route,
without saved panel/stream intent. Native opening uses its existing start panel
with no selected target or automatic start.

The host independently checks original caller authority and operation eligibility
before dispatch and delivery. Receiving-client authority grants nothing to the
original agent. Missing origin provenance is denied, with an ordinary UI handoff.

The typed download adapter is intentionally disabled. No download command is
negotiated or registered as an agent tool; raw broker requests are refused.
Discovery labels file-download unavailable because original-agent authority does
not yet travel through receiving-client token issuance and egress. Files opens
the ordinary Download UI owner. Pure receipt models do not enable file delivery.

Validation is tracked in the discovery union record. Browser fixtures establish
source behavior, not installed-device or mixed-release acceptance.
