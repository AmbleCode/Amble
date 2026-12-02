# agent-browser-preview

The live picture above the composer while an agent drives a browser (ADR-0362). `agent-panel.tsx`
mounts `AgentBrowserPreview`; everything else is here.

It asks the host only while the agent is running, the app and panel are on screen, the computer is
online and advertises `agentBrowserPreview`: every 1.5 s while the browser is being driven, every 3 s
otherwise, one request at a time. Open tab is offered only where this device's browser store holds the
tab.

Host side: `server/src/features/agent-session/agent-browser-preview`.
