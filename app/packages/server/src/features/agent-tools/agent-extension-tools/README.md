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

## The plugins switch (host contract)

Each computer has one "Turn off plugins / Turn on plugins" switch (persisted
`pluginsEnabled`), on unless the owner turned it off.

| Aspect                | Contract                                                                                                                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Execution             | While on, every installed add-on whose own `enabled` is not `false` runs. While off, none runs, so their surfaces and tools go away. Built-in plugins are not affected. Trust, compatibility, platform and owner-only gates are unchanged. |
| Saved choices         | The switch never changes a per-add-on `enabled`, installed packages, settings or data. A choice made per add-on while off takes effect when the switch is turned on.                                                                       |
| Older clients         | They receive the real `config.pluginsEnabled`; one that only knows the always-on period shows its old off notice and switch when it is `false`.                                                                                            |
| Older hosts           | A host without `server_info.features.pluginsSwitch` keeps add-ons on. A current client offers the switch there only when that host reports `pluginsEnabled: false` (`COMPAT(pluginsSwitch)`).                                              |
| Agent tools           | While off, `list_extensions` lists no add-on tools and `call_extension` gets the ordinary unavailable denial. A call whose add-on is stopped in flight has its result withheld.                                                            |
| Preview test sessions | The test-only fixture session is refused while any installed add-on is set to run (`bootstrap.ts`).                                                                                                                                        |

Diagnostic codes: `EXTENSION_TOOL_UNAVAILABLE`,
`EXTENSION_TOOL_DENIED`, `EXTENSION_TOOL_CHANGED`, `EXTENSION_TOOL_SCOPE_DENIED`,
`EXTENSION_TOOL_OUTPUT_LIMIT`. The earlier switch record is
[`docs/implementation/extensions-switch-20261025.md`](../../../../../../docs/implementation/extensions-switch-20261025.md).

Required verification and the shared-host handback dependency are recorded in
[`docs/implementation/agent-extension-starter-20261024.md`](../../../../../../docs/implementation/agent-extension-starter-20261024.md).
