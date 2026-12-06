# Amble Agents for VS Code

Amble Agents is the separate agent-control extension for the Amble host you connect to. Its movable Agents panel,
Explorer section and editor tab share the selected connection with Amble.
Install both matched extensions; Amble Agents declares Studio as its connection
dependency. Opening Agents does not open Studio or start a host/provider.

Run **Amble Agents: Open Agent Panel**, then **Select Shared Host**. The existing
native chooser handles local IPC, password hosts and paired connections. Studio
keeps saved hosts, credentials and device identity in its own secure storage.
Selecting or disconnecting a host is shared; closing a chat/view is independent.
Move the Agents view using VS Code's **View: Move View** command.

The panel lists all agents the selected host authorizes, across workspaces,
with workspace filtering, search, status and archived conversations. Select a
conversation to read live/paged history, send, stop, respond to the exact provider
permission request, or explicitly archive it. Drafts remain tied to their chat and
clear only after acceptance of the unchanged edit snapshot. Creation still requires
an approved workspace and an available host provider; the host validates the chosen
catalog model or explicitly entered model ID.

**Edit Model Orchestration** exposes the existing host model configuration:
enablement, orchestrator and helper models. The reported worker limit is read-only;
Open Studio manages it until the public connection can prove capability support. It patches only changed supported fields through the authenticated config RPC. Host policy and grants remain
authoritative. **Open Studio Tools** reaches files, terminals, previews,
publishing, schedules, settings and other existing workflows. **Open Remote
Desktop** retains the capable host's capture/input authority.

**Preview release.** Version 0.2.4 is an early public release and works together with Amble (`lyrestudio.amble-studio`), which VS Code installs automatically. Report problems to support@lyrestudio.net. Full guide: https://www.amblecode.com/docs/vscode-and-editor-extensions.html
