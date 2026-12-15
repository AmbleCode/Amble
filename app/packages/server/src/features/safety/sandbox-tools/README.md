# Sandboxed agent tools

Runs an agent's Amble-run file and shell tools inside a disposable Docker or Podman container
instead of directly on this computer. Off by default; nothing changes until the owner turns it on in
Settings > this computer > Sandboxed agent tools (or writes `sandbox-tools.json` in the Amble home).

Design and settings shape are adapted from OpenClaw's sandboxing (MIT, tag v2026.12.11). The notice
is in `legal/third-party-notices.txt` and at the top of `config.ts`.

## What is contained (phase 1)

| Runs in the container | Where it runs today |
| --- | --- |
| `read_file`, `list_files`, `grep`, `write_file`, `edit_file` of the **Amble AI / remote-model harness** (`server/agent/providers/remote`) | container, through `docker|podman exec` with fixed argv |
| `sandbox_exec` (one shell command, `sh -lc`), added for sandboxed sessions | container |
| Host terminals (`create_terminal` and friends) of that harness | **not offered** in a sandboxed session, because they run on this computer; `sandbox_exec` replaces them |

## What is not contained

- Tools that run **inside a provider's own CLI or app**: Claude, Codex, OpenCode, Pi, OMP, Gemini,
  Copilot and the other ACP providers. Their shell, file and patch tools run in the provider process,
  and Amble cannot route them into a container. Turning the sandbox on does not change them.
- Amble-run MCP tools that are not shell or file tools (browser, schedules, memory, and so on).
- The dangerous-command floor (`../dangerous-commands`) is a prompt, not a sandbox, and is unchanged.
- A container is not a perfect boundary. It limits file and process reach: no network by default,
  all capabilities dropped, `no-new-privileges`, a process limit.

## Settings

`config.ts` (`SandboxToolsConfigSchema`):

- `mode`: `off` | `non-main` | `all`. `non-main` sandboxes Bots, schedules and daemon-started agents and
  leaves sessions a person drives alone.
- `scope`: `agent` | `session` | `shared` (one container per agent, per session, or one for all;
  with workspace access and `shared`, one per workspace folder).
- `workspaceAccess`: `none` (a private folder in the Amble home, mounted at `/workspace`), `ro`
  (workspace mounted read-only at `/agent`; write and edit tools refuse), `rw` (mounted at `/workspace`).
- `extraFolders`: absolute host folders, read-only unless `readOnly: false`.
- `image`, `setupCommand` (runs once after create, `sh -lc`; a failure removes the container),
  `network` (`none` by default; `bridge` or a named network; `host` and `container:*` are refused),
  `readOnlyRoot`, `user`, `memory`, `cpus`, `pidsLimit`, `env`, `idleHours`.
- `backend`: `auto` | `docker` | `podman`. Remote (SSH, cloud) backends are not part of phase 1.

A container is rebuilt on its next use when any setting that shapes it changes (a hash label on the
container is compared). Idle containers are removed after `idleHours`.

## Failure behaviour

When a session is sandboxed and no engine is running, or the container cannot be created, its tools
return an error. They never fall back to running on the host.

## Files

- `config.ts` schema, read and atomic save. `decision.ts` mode and scope. `manager.ts` container
  specs, create, recreate, setup, exec, prune. `executor.ts` container-side tools.
  `host.ts` ties them to a session. `settings.ts` the `sandbox.tools.*` owner RPC.
- The engine boundary is `../../cloud/temporary-containers` (`ContainerCliRuntime.engine()` and the
  command runner); no second Docker client exists.
- Hook: `server/agent/providers/remote/index.ts` (`sandboxTools` option; wired in
  `features/models/remote-models/provider-definition.ts`).

## Not done in phase 1

- SSH, OpenShell and cloud backends; a sandboxed browser; per-agent overrides of the global settings.
- Running a whole Bot inside a container. The `bot-isolation` local-container backend places a Bot's
  own process behind an endpoint; this feature only runs tools. They are different things and the
  port there is unchanged.
- Hosting provider CLIs in a container.

## Tests

`config.test.ts`, `manager.test.ts`, `executor.test.ts`, `host.test.ts`, `settings.test.ts` use a fake
command runner. `sandbox-docker.local.e2e.test.ts` runs against a real engine and skips when neither
Docker nor Podman is running.
