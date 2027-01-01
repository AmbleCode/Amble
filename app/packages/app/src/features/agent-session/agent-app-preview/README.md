# agent-app-preview

The card above the composer while an agent drives an app preview, native (iPhone, iPad, Watch,
CarPlay, Duo, Android, Wear) or web. The preview form of `agent-browser-preview` (ADR-0362) and
`agent-desktop-preview`; `AgentControlCard` is shared with the desktop one.

- Native previews: the host records the agent's `preview_*` calls. The picture is the agent's own
  latest screenshot, so the card never captures the device.
- Web previews are browser tabs on a workspace service. When the tab the agent drives is one, this
  card replaces the browser card.
- It ends 30 s after the last call or with the turn. Stop stays the composer's own.

Host side: `server/src/features/app-development/agent-preview-tools/` (`use.ts`,
`activity-session.ts`), advertised as `features.agentPreviewActivity`.
