# Browser agent access

`BrowserAgentAccessSettingsSection` lets the host owner choose between every agent and only the
agents and workspaces they list (`agent:ID`, `workspace:ID`, one per line) using the Amble browser.
It reads and writes the host's policy over the local-owner IPC route only (`remoteOwner.browserAccess`
-> `/api/browser-access`); a paired client or an agent has no route to it and the section renders
nothing there. Turning the list off asks for confirmation. Unreadable lines are reported, never
dropped. The server owns enforcement and the audit trail: see
`packages/server/src/server/browser-tools/README.md`.

The list is typed ids for now; a picker over workspaces and agents is a follow-up.
