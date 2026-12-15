# agent-desktop-preview

The live picture above the composer while an agent controls a computer with the `desktop_*` tools,
the desktop form of `agent-browser-preview` (ADR-0362). `agent-panel.tsx` mounts
`AgentDesktopPreview`.

It asks the host only while the agent is running, the app and panel are on screen, the computer is
online and advertises `computerDesktopPreview`, and this person manages it: every 1.5 s while the
agent controls an application, every 3 s otherwise, one request at a time.

Pressing it opens the existing Remote Desktop viewer (`/remote-desktop?watch=<agentId>`), view only.
`AgentDesktopWatchBar` adds Back to chat and the agent's Stop; **Take control** stops the agent
first. Back ends the viewing session.

Host side: `server/src/features/safety/computer-use/desktop-preview.ts`.
