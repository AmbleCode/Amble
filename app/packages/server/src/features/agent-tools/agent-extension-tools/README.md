# Native extension tools

Source prototype for v0.2.0; validation and installed acceptance are pending.

The public entry registers `list_extensions` and `call_extension` in the existing
Amble tool catalog. The bootstrap injects the existing PluginService and original
Session authority; this feature constructs neither a runtime nor a second agent.
Provider policies, native/compact catalog delivery, Manager and restricted Song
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

## Add-ons are always on (host contract)

Owner direction (2026-11-02): Extensions are now add-ons and are always on. The former
per-computer Extensions switch (persisted `pluginsEnabled`, off by default since
2026-10-25) no longer gates anything on a current host.

| Aspect                | Contract                                                                                                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Execution             | Every installed add-on whose own `enabled` is not `false` starts with the host. Trust, compatibility, platform and owner-only authorization gates are unchanged.                                                                                              |
| Saved setting         | A `pluginsEnabled` value in `config.json` is kept and ignored; installed packages, per-add-on `enabled`, settings and data are untouched.                                                                                                                     |
| Older clients         | `get_daemon_config_request` still reports `config.pluginsEnabled: true`, so their controls stay usable. A `pluginsEnabled` patch is accepted and ignored. Both are tagged `COMPAT(addOnsAlwaysOn)`.                                                           |
| Older hosts           | A current client shows the old switch only when a host reports `pluginsEnabled: false`, so the owner can still turn add-ons on there.                                                                                                                         |
| Agent tools           | `list_extensions` and `call_extension` no longer return `EXTENSIONS_DISABLED`. Disabled, removed or reloaded add-ons and callers without current owner authority get the ordinary denials. A call whose add-on is disabled in flight has its result withheld. |
| Preview test sessions | The test-only fixture session is refused while any installed add-on is configured to run (`bootstrap.ts`).                                                                                                                                                    |

Diagnostic codes: `EXTENSION_TOOL_UNAVAILABLE`,
`EXTENSION_TOOL_DENIED`, `EXTENSION_TOOL_CHANGED`, `EXTENSION_TOOL_SCOPE_DENIED`,
`EXTENSION_TOOL_OUTPUT_LIMIT`. The retired switch record is
[`docs/implementation/extensions-switch-20261025.md`](../../../../../../docs/implementation/extensions-switch-20261025.md).

Required verification and the shared-host handback dependency are recorded in
[`docs/implementation/agent-extension-starter-20261024.md`](../../../../../../docs/implementation/agent-extension-starter-20261024.md).
