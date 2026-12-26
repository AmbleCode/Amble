# Native extension tools

Source prototype for v0.2.0; validation and installed acceptance are pending.

The public entry registers `list_extensions` and `call_extension` in the existing
Amble tool catalog. The bootstrap injects the existing PluginService and original
Session authority; this feature constructs neither a runtime nor a second agent.
Provider policies, native/compact catalog delivery, Manager and restricted Bot
catalogs retain their existing owners. Voice-only catalogs omit these tools.

`defineRpc({ name, input, output, agent: { description, title? } })` explicitly
advertises a workspace-scoped RPC. Its input must require string `projectId` and
`workspaceId` fields. The plugin worker serializes a bounded JSON input schema;
the host removes those two scope arguments from agent discovery and supplies
them from the original agent placement at dispatch. The ordinary panel calls
the same contract through `useRpc`. Other RPCs remain private.

Generic discovery stays present for a supported agent session, so later plugin
installation/enablement is visible without rebuilding an extension-specific
launch catalog. List summaries first; pass `extensionId` to page full action
schemas. Pages contain at most ten extensions/actions. Plugin initialization
accepts up to 100 advertised actions and 32 KiB per action schema; output is
bounded to 1 MiB. The plugin runtime supplies fresh generation tokens on reload.

Only enabled, running configured plugins appear. Global/per-plugin disable and
removal invalidate discovery and calls immediately; old generations cannot call
either a private RPC or a new plugin instance. Current original principal,
session `daemon.manage`, project/workspace placement and outgoing result guards
are checked. This retains owner-only generic plugin authority. Pairing,
Developer grants and app-only invitations do not grant native extension access.
No owner password, token discovery, HTTP listener or manual MCP entry is added.

Calls use the existing bounded plugin invocation lifecycle. Cancellation or
connection loss can leave a mutation's outcome unknown; read state before
retrying. Do not turn long media renders into unbounded RPCs: an engine adapter
must provide job status/cancel operations and own its processes and disposal.
This generic feature does not itself implement an editor. The optional
[`video-editor` example](../../../../../extensions/video-editor/README.md)
adds persistent media, a main-panel canvas editor, shared history and bounded
export jobs through this path. It remains an unvalidated source drop, not an
installed or remote-preview acceptance.

## Plugin switch (host contract)

Owner decision for 0.2.5 (2026-12-07): each computer has a switch for third-party plugins
(persisted `pluginsEnabled`). It is on unless the value is `false`. Amble's own add-ons are always
on. This replaces the 2026-11-02 direction that retired the switch.

| Aspect                | Contract                                                                                                                                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Execution             | Every installed add-on whose own `enabled` is not `false` starts with the host. With the switch off, third-party plugins do not start, and running ones stop. Trust, compatibility, platform and owner-only authorization gates are unchanged.        |
| Amble's own           | Built-in plugins, copies shipped with the app, and folders installed by Amble's add-on download (`<home>/addons/<id>-<version>-<8 hex>`). Everything else, including a developer checkout of an Amble add-on, is third-party.                         |
| Saved setting         | Hosts from 0.1.10 to 0.2.4 ignored the value, so the first start with the switch turns a saved `false` back on once and records that in `<home>/plugin-switch.json` (`COMPAT(pluginSwitchRestored)`). Later choices are honoured.                     |
| Clients               | `get_daemon_config_request` reports the saved value. Hosts with the switch advertise the `pluginGlobalSwitch` server feature; a current client offers to turn it off only there. A client still offers to turn it on wherever a host reports `false`. |
| Agent tools           | A third-party plugin stopped by the switch publishes no agent tools. Disabled, removed or reloaded add-ons and callers without current owner authority get the ordinary denials. A call whose add-on is disabled in flight has its result withheld.   |
| Mac App Store host    | Does not advertise the switch.                                                                                                                                                                                                                        |
| Preview test sessions | The test-only fixture session is refused while any installed add-on is configured to run (`bootstrap.ts`).                                                                                                                                            |

Diagnostic codes: `EXTENSION_TOOL_UNAVAILABLE`,
`EXTENSION_TOOL_DENIED`, `EXTENSION_TOOL_CHANGED`, `EXTENSION_TOOL_SCOPE_DENIED`,
`EXTENSION_TOOL_OUTPUT_LIMIT`. The retired switch record is
[`docs/implementation/extensions-switch-20261025.md`](../../../../../../docs/implementation/extensions-switch-20261025.md).

Required verification and the shared-host handback dependency are recorded in
[`docs/implementation/agent-extension-starter-20261024.md`](../../../../../../docs/implementation/agent-extension-starter-20261024.md).
