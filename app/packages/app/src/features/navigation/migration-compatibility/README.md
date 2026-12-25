# Project compatibility

Read-only project inventory for people continuing work with another agent. The
Project context owner composes `MigrationCompatibilityPanel` in an authorized
workspace. Only an explicit check lists files; opening the panel does not start
an agent, connect a tool, reconcile skills or change project configuration.

The scan uses the existing `DaemonClient.listDirectory(cwd, relativePath)`
filesystem gateway. It examines known root filenames and agent directories, with
32 directory requests, 400 entries per directory, 100 findings and three nested
levels per rules/skills/commands/agents folder. It never reads file contents,
credential stores, home or parent directories. The gateway retains project
grants, path validation and symlink policy. Failed directories are not checked;
they are never interpreted as successful empty discovery. Host errors are
redacted to `COMPATIBILITY_DIRECTORY_UNAVAILABLE` with a workspace-relative path.

`Found` means a directory response included the filename. Instructions, rule
conditions, imports, skill availability and connection state are **not** inferred
from presence. Provider readiness and MCP support come from the selected
provider's snapshot. Session model/mode are shown only for a matching runtime
provider. Optional version-1 `runtimeInfo.extra["amble.runtimeInspection"]`
reports can supply a runtime engine version, instruction source labels, launch
tool names and historical native MCP call outcomes for the matching session.
Old hosts and unsupported report versions retain the unknown fallback. A report
does not establish that a runtime remains active or that a tool is connected.
Source labels outside the workspace use a fixed category. Malformed source paths
and tool names fail closed. Skills, hooks and live connection health remain
unreported. The host collector and evidence are documented in
[agent runtime inspection](../../../../server/src/features/agent-session/agent-runtime-inspection/README.md).
Do not use provider discovery/diagnostic calls to fill this gap: they can start
provider discovery processes and still cannot prove a session loaded these files.

The controller invalidates late results and follow-up reads after host/project,
client, visibility or disposal changes. Reconnection retains a marked previous
inventory for the same scope. React effect replay can reactivate the model;
real disposal still suppresses publication. Composition must supply a scope key
containing computer and workspace identity, pass only current scoped provider
metadata, and omit privileged navigation callbacks for restricted users.

Open file, Manage tools and Agent software route through their existing owners.
File discovery does not expand their authorization. No third-party parser is
added: a new JSON/TOML resolver would duplicate provider behavior while retaining
none of its runtime evidence. Existing React/RN and filesystem owners handle
this bounded presentation.

The filename families follow the official
[Claude memory](https://code.claude.com/docs/en/memory),
[Codex instruction](https://developers.openai.com/codex/guides/agents-md) and
[OpenCode rules](https://opencode.ai/docs/rules/) guides. Their loading behavior
depends on the provider version/settings and is deliberately not reimplemented.
New copy uses `projectContext.compatibility.*` with English default values;
`copy.ts` supplies a focused catalog for translation work.

Tests cover metadata-only discovery, path denial/redaction, traversal-shaped
names, request/entry/recursion/result bounds, pending deduplication, inactive and
offline states, project/client changes, disposal and StrictMode replay. Renderer
checks exercise explicit scanning and the existing owner callbacks separately
from real host/provider acceptance.
