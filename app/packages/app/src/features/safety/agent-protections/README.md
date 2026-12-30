# Agent protections setting

`AgentProtectionsSettingsSection` renders the "Security" switches on the selected computer's
Settings > Permissions page. It is gated on `server_info.features.agentProtections` and on
`daemon.manage`: an older host, or anyone but the Owner, sees nothing, and the host refuses the
RPC anyway. No agent tool can reach this path.

A switch that is on applies a stricter rule; the host decides which start on. Turning one off asks
for confirmation and says what agents can then do; turning one on does not. Until the host has
answered, the switches show on and cannot be changed.

The wire contract lives in `packages/protocol/src/agent-protections.ts`; host behavior lives in
`packages/server/src/features/safety/agent-protections`.
