# agent-browser-preview

The live picture above the composer while an agent drives a browser (ADR-0362). `agent-panel.tsx`
mounts `AgentBrowserPreview`; everything else is here.

It asks the host only while the agent is running, the app and panel are on screen, the computer is
online and advertises `agentBrowserPreview`: every 1.5 s while the browser is being driven, every 3 s
otherwise, one request at a time. Open tab is offered only where this device's browser store holds the
tab.

Host side: `server/src/features/agent-session/agent-browser-preview`.

## Take control / Hand back

While an agent uses a tab, the card above the composer and a bar on the tab itself say who is in
control, with **Take control** / **Hand back** and **Stop** (Stop is the agent's own cancel). The bar
reads `control-store.ts`, which the preview writes on each poll, so it shows while that chat is open
on this device. The buttons send `agent_take` / `agent_hand_back` through `botLiveBrowser`; the host
answers with `agentControl` (`holder`, `resumeSnapshotRequired`). A host or client without the
`agentBrowserControl` capability shows no buttons.

The model follows OpenBot's computer controls (`computer-controls.tsx`, MIT, Copyright (c) 2026
CopilotKit): one button that is Take control or Hand back, shown in chat and on the surface itself. No
code is copied; the state names and wording match the desktop control note (holder `agent` | `human`).
