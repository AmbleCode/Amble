---
name: amble
description: Use Amble's built-in workflows for requests to publish or share an app, show a preview, use a browser or remote desktop, run commands, manage workspaces or agents, and schedule work. Maps ordinary requests to available tools and UI actions.
---

> Modified by Amble on 2026-09-19: product wording and documentation guidance.
> Modified by Amble on 2026-09-30: skill names and references use Amble; runtime API identifiers remain compatible.
> Modified by Amble on 2026-10-10: persistent product narration guidance.
> Modified by Amble on 2026-12-25: tool parameters match the current schemas.

Amble combines agents, workspaces, terminals, interactive app previews, remote
desktop, sharing and publishing. Use the person's ordinary request to select an
existing workflow; they do not need to name Amble's integration or command.

Use Amble in user-facing narration: "Amble tools", "Amble provider list" and
"Amble orchestration", including when invoking a compatible legacy tool or skill
alias. Keep executable tool, provider, package, storage and protocol identifiers
exactly as supplied. Preserve upstream attribution and source history. This rule
does not authorize an operation or change an account.

## Choose the existing workflow

For video editing or another installed extension's app, use `list_extensions`
when available to discover enabled native operations, then `call_extension`
with its exact schema and generation. Amble agents control the extension in the
main workspace panel; no separate AI editor or manual per-extension MCP entry
is needed. Current host authority and tool policies apply. Rediscover after
reload, disable or removal and inspect state before retrying an uncertain edit.

Use the tools actually exposed to the session and their current schemas. A feature
may exist in Amble's UI without a direct agent tool. When exposed, use
`get_capabilities` for the actual current catalog and live workflow targets;
`open_workflow` opens an exact discovered owner without executing its action.
Unavailable original-caller authority is a real limit, even if a receiving client
has broader access. Use permitted UI automation
when available, or explain the exact next step in Amble. Resolve the intended app,
computer and destination from current context; ask only when that choice matters
and remains ambiguous. Keep existing host permissions and confirmations.

| Ordinary request                                                                                      | Start here                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Publish my app to the App Store/Google Play", "TestFlight", "deploy this site", "build an installer" | Workspace **Publish**; **Release tools** for curated fastlane actions. Inspect destination and readiness, prepare the release, then retain its review/confirmation. Use Amble's bundled fastlane when available. Available `inspect_publish`/`prepare_publish`/`get_publish_preparation` tools inspect and prepare only; execution remains in the reviewed Publish owner. |
| "Show me a preview", "run/try this app"                                                               | Inspect/reuse managed workspace scripts, then the relevant app/browser/native preview. Reveal a discovered view with `focus_view` when requested.                                                                                                                                                                                                                         |
| "Open remote desktop", "show my monitor"                                                              | The selected computer's **Remote Desktop** surface and screen selection; clarify viewing versus control if needed. View focus cannot open or control a desktop session.                                                                                                                                                                                                   |
| "Use my browser", "click/fill/test this page"                                                         | Discover the intended browser/tab. Amble's `browser_*` tools reach workspace Amble tabs; personal browsers need their own available integration or a user handoff.                                                                                                                                                                                                        |
| "Share this app with someone"                                                                         | **Share app**, with explicit invitation creation and app-only access. Public release remains **Publish**.                                                                                                                                                                                                                                                                 |
| "Run this command", "check logs", "commit my changes"                                                 | Managed scripts, workspace terminals, Files/Changes/GitHub and available project tools.                                                                                                                                                                                                                                                                                   |
| "Ask another agent/computer", "continue their work"                                                   | Profiles/provider discovery and existing assignments; `cross_host_agent` discovers connected candidates.                                                                                                                                                                                                                                                                  |
| "Remind me", "check every morning"                                                                    | A heartbeat for this conversation or a schedule for a fresh agent; retain exact cadence and time zone.                                                                                                                                                                                                                                                                    |
| "Download / send / link me that file"                                                                 | Reply with the absolute path (and project-relative path), computer name if remote, size/SHA-256 for build artifacts. Downloading from another device is the existing Files/Download UI.                                                                                                                                                                                   |

Read [capabilities](references/capabilities.md) for publishing, preview, browser,
desktop, sharing, external connections and other product owners. Read only the
parts relevant to the task. [Tool index](references/tool-index.json) lists every
built-in source-catalog tool by intent and availability, including restricted
profiles. [CLI and app workflows](references/cli-and-app.md) covers command
discovery, diagnostics, context, review and other app-owned actions.
These are references; the current session's tools and schemas decide execution.
Missing tools, disabled preferences, disconnected
clients and unsupported platforms need their actual recovery; do not invent a
callable tool, install dependencies unnecessarily or claim an action succeeded
from documentation alone.

## Connected hosts

Call `list_hosts` to discover the calling daemon (`self`) and its registered destinations (`hosts`). Use a destination's `serverId` for tool calls; labels are display names.

`create_workspace`, `list_workspaces`, `inspect_workspace`, `update_workspace`, `create_agent`, `send_agent_prompt`, `get_agent_status`, `get_agent_activity`, and `list_agents` accept `serverId`. Omit it for the calling daemon. Other MCP tools operate on the calling daemon.

Keep an agent's `{ serverId, agentId }` together. For example, call `send_agent_prompt` with:

```json
{
  "serverId": "srv_build",
  "agentId": "agent_123",
  "prompt": "Continue",
  "activeTurnBehavior": "steer"
}
```

Remote paths and workspace IDs belong to the destination. Remote `list_agents` has no caller-directory default; pass `cwd` to filter it.

Manage registrations through the CLI; use the returned `registrationId` for updates and removal:

```bash
amble-foundation --host localhost:6768 host add localhost:6779 --label build
amble-foundation --host localhost:6768 host ls --json
```

## Projects

Manage the daemon's project registry through the CLI:

```bash
amble-foundation project create [path]
amble-foundation project ls
amble-foundation project rename <project-id> <name>
amble-foundation project rename <project-id> --reset
amble-foundation project delete <project-id>
```

For a local daemon, `project create` defaults to the current directory and resolves relative paths on the CLI machine. With `--host` or `PASEO_HOST`, always provide a path; the target daemon interprets it on its own machine. Deleting a project archives its active workspaces and removes the project from Amble without deleting the project directory.

## Workspaces

**`create_workspace`** — create a workspace independently of any agent. Required: `isolation` (`local` or `worktree`). Worktree isolation supports `mode: "branch-off" | "checkout-branch" | "checkout-pr"`: use `branchName`/`baseBranch` for a new branch, `branch` for an existing branch, or `prNumber` plus optional `forge` for a change request. Use `path` for a local directory or source checkout and `projectId` for its owning project; without a path, a worktree may resolve its source from `projectId`. `worktreeSlug` controls the managed path, and `metadata` attaches initial structured JSON metadata. Returns the workspace descriptor centered on `workspaceId` (including `metadata`).

`background` hides the workspace from the UI. It inherits your visibility when omitted. Omit it unless the user asks for a specific value.

Choose `baseBranch` explicitly: `origin/main` selects the remote-tracking branch; `refs/heads/main` selects local main. Bare `main` prefers local main when it exists, otherwise origin/main. Amble retains the resolved ref for workspace comparisons, even after rebasing the branch or changing its PR target.

**`list_workspaces`** — list active workspaces (including `metadata`), excluding background workspaces unless `includeBackground: true`.

**`update_workspace`** — `{ workspaceId?, title?, metadata? }`. Update a workspace's user-visible title (`null` clears it back to the derived name) and/or patch its structured metadata. Omit `workspaceId` to update your current workspace on the calling daemon (pass `workspaceId` when targeting a remote `serverId`). `metadata` is a top-level JSON patch: keys replace their values, and `null` removes a key. Common keys include `issues` (array of issue URLs or refs) and `body`/`summary`/`notes`, alongside any custom JSON keys.

**`archive_workspace`** — `{ workspaceId }`. Archives the workspace, its agents, and its terminals. Local directories remain; Amble removes an owned worktree only after its final active workspace reference is archived.

**`rename_workspace`** — `{ workspaceId?, title }`. Rename workspace (kept for backward compatibility; prefer `update_workspace` when also updating metadata).

## Workspace scripts

Configured `paseo.json` scripts use the same supervised lifecycle from tools and the CLI.

**`list_workspace_scripts`** — `{ workspaceId }`. Lists configured scripts with lifecycle, service port, proxy URLs, health, exit code, and terminal ID.

**`start_workspace_script`** — `{ workspaceId, scriptName }`. Starts one configured script through Amble's managed workspace-script launcher and returns its status metadata.

**`stop_workspace_script`** — `{ workspaceId, scriptName }`. Stops a running script through its supervised terminal and returns the stopped status metadata.

The matching CLI surface accepts either an explicit workspace ID or resolves the current directory:

```bash
amble-foundation script ls [--cwd <path> | --workspace <workspace-id>]
amble-foundation script start <name> [--cwd <path> | --workspace <workspace-id>]
amble-foundation script stop <name> [--cwd <path> | --workspace <workspace-id>]
```

## Agents

**`create_agent`** — required: `title`, `initialPrompt`. Top-level creation and creation on another host also require an explicit `<provider>/<model>` from the available providers and models. Agent-scoped creation on your own host may omit `provider` to use configured helpers or inherit the caller's known provider and model when none are enabled. A provider-only request selects that provider's least busy saved helper when configured; do not guess an unknown model. Optional: `workspaceId`, `detached`, `subscribe`, `settings`, `labels`. Returns `{ agentId, workspaceId, … }`.

Initial runtime settings live under `settings`: `modeId`, `thinkingOptionId`, and provider-specific `features`. Agent profiles are the preferred source for these values. For Codex fast mode, pass `settings: { features: { "fast_mode": true } }` when creating the agent.

Agent-scoped creation creates your subagent unless you pass `detached: true`, which makes an independent agent with no parent link or archive cascade. On your own host, omit `workspaceId` to use your current workspace. On another host, first list or create a workspace with that `serverId`, then pass its `workspaceId` and the same `serverId` to `create_agent`. Placement never changes parentage.

Keep the default attached mode unless the user asks for an independent agent. Detaching an existing subagent is a user action in the subagents track, not an agent tool. A cross-workspace child remains your subagent even though it also appears as a normal tab in its workspace.

`subscribe` creates a durable subscription to the new agent. It defaults to true for attached subagents and false for detached ones. Set it to `false` when you want explicit reporting or no completion callback.

**`send_agent_prompt`** — `{ agentId, prompt, activeTurnBehavior? }`. Use for follow-ups to an existing agent. Agent callers default to the computer's "Subagent replies" setting (`always-steer` unless the owner changed it, which steers safely); other callers default to `interrupt`. Explicit `steer` amends a running task without replacing it or clearing pending input; unavailable steering reports a diagnostic. Use `interrupt` only when replacement is intended. A subagent's `queue` to its own parent steers while that setting is `steer` or `always-steer`. CLI agent sends use the same defaults and accept `--behavior steer|interrupt`. Agent-scoped calls return a queued receipt immediately; messages to each recipient deliver after two quiet seconds. Top-level calls return after dispatch acknowledgement. Sending does not change your subscriptions: the response reports `subscribed: true | false`. Call `subscribe_agent` when you want lifecycle updates from an agent you are not subscribed to.

**`subscribe_agent`** / **`unsubscribe_agent`** — `{ agentId, serverId? }`. Create or remove your subscription to an agent. **`list_agent_subscriptions`** lists yours.

**`update_agent`** — `{ agentId, name?, labels?, settings? }`. Use `settings` for runtime changes on an existing agent: `modeId`, `model`, `thinkingOptionId`, and provider-specific `features`. For Codex fast mode, pass `settings: { features: { "fast_mode": true } }`.

**`switch_agent_account`** — `{ agentId?, provider, model? }`. Moves an agent (omit `agentId` for yourself) to another connected key, account, provider or model through the same-chat account Fork: same agent id, timeline, workspace, labels, mode and Goal, history rebuilt (bounded to 100,000 characters) into a fresh session, no inference during the switch, no new tab. Call `list_agent_switch_targets` first for eligible targets and refusal reasons, and `list_models` for the model id. Moving yourself takes effect after your current reply. `update_agent` `settings.model` stays the way to change only the model on the current provider. The history goes to the target provider; no credentials are read or returned.

**`list_agents`** — filter by `query`, `workspaceId`, `cwd`, `statuses`, `labels`, `includeArchived`, and cap with `limit` (default 20, max 100); set `includeBackground: true` to include agents in background workspaces.

**`unload_agent`** — `{ agentId }`. For "free memory" or "unload this finished chat", request release when exposed. Current host hidden-chat eligibility, configured idle grace, work/input/provider safety and configured pressure policy govern; Owner or approved-project Developer access still applies. Its saved conversation resumes on the next prompt. Check `unloaded` before reporting release. Pane close, cancellation, `kill_agent` and archive keep their existing owners.

**`archive_agent`** — `{ agentId }`. Interrupts if running, removes from active list.

### Agent delegation

- Create a managed child from its intended Amble parent using agent-scoped `create_agent`. Use `workspaceId` to place the child in another workspace. If a provider-native child cannot confirm its Amble caller scope, have the intended parent make the call.
- Before delegating with the CLI, verify that `PASEO_AGENT_ID` identifies the intended parent on the target daemon. If the ID is missing or differs, have the intended parent make an agent-scoped call. User-initiated top-level launches can run without a caller.
- Read the created child on its host. Compare `get_agent_status` → `snapshot.labels["paseo.parent-agent-id"]` or `amble agent inspect <child-id> --json` → `ParentAgentId` with the intended parent ID. If the relationship cannot be verified, report the child ID and observed state and pause creation retries until the existing child is accounted for.

## Cross-host task selection

Use `cross_host_agent` with `operation: "discover"` to find candidates on connected
computers without asking the person for IDs. Continue with
`hostOffset: nextHostOffset` or a host's `workspaceCursor`/`agentCursor` until the
relevant catalog is complete. Offline, denied or partial searches are not proof
that no suitable agent exists. Inspect likely candidates with `includeContext:
true`. Use a clear task match automatically; ask when several candidates fit or
the available context is insufficient.

If a completed read returns `CROSS_HOST_READ_REFRESH_REQUIRED`, read again with
a fresh request ID so current access is checked. Creation/send retry IDs still
stay unchanged after unknown write outcomes; never repeat a write to refresh access.

Collaborate with `operation: "send", activeTurnBehavior: "steer"`. Unsupported
peers and pending input return diagnostics without replacing work; wait for idle
or resolve the actual blocker, never silently fall back to interrupt. If no agent
fits and delegation is authorized, create in the selected computer's approved
workspace, optionally provisioning an isolated `create_workspace` first. Pass
the user's provider, task title and `settings` (`model`, `modeId`,
`thinkingOptionId`); reuse request IDs after unknown creation outcomes. New options
require updated local bridge components and safe sends require the target flag.

## Agent profiles and provider discovery

**`list_profiles`** — named launch bundles configured by the human. Before choosing how to launch a delegated agent, call this tool and read every profile's `notes`. Pick a named profile the user requested, or the profile whose notes best match the work.

There is no `profile` parameter on `create_agent`. Materialize the selected profile into the call:

- combine `provider` and `model` as the `provider/model` value for `create_agent.provider`
- copy `modeId` to `settings.modeId`
- copy `thinkingOptionId` to `settings.thinkingOptionId`
- copy `systemPrompt` to `settings.systemPrompt`
- copy `options` to `settings.features`

Omit absent values. Do not remember a selected profile or infer drift later; a profile is only launch configuration.

If no profile fits, or no profiles are configured, use the provider discovery tools below rather than guessing. Tell the user when you fall back because no configured profile fits.

**`list_providers`** — compact provider availability and modes.

**`list_models`** — full model list for one provider. Use only when you need model IDs or thinking options; the list can be large.

**`inspect_provider`** — compact provider capability and feature inspection. Required: `provider`; pass `cwd` when you are not in an agent-scoped session. Optional: `settings` with draft `model`, `modeId`, `thinkingOptionId`, and `features`.

Only set feature IDs returned by `inspect_provider`. For Codex fast mode, look for `fast_mode` and pass `settings: { features: { "fast_mode": true } }` to `create_agent` or `update_agent`.

## Schedules and heartbeats

**`create_schedule`** — starts a new agent on a cron cadence. Required: `prompt`, `cron`; `provider` is required for top-level callers and may inherit the caller's provider in agent scope. Optional: `timezone`, `name`, `cwd`, `isolation`, `maxRuns`, `expiresIn`. Use when the recurring work should live in fresh agents.

**`create_heartbeat`** — sends you a prompt on a cron cadence. Required: `prompt`, `cron`. Optional: `timezone`, `name`, `maxRuns`, `expiresIn`. Use for reminders, PR/build babysitting, and status checks that should return to this conversation.

**`delete_heartbeat`** stops it. MCP intentionally exposes no heartbeat update tool; delete and recreate when its task or cadence changes.

Schedules have the full list/inspect/update/pause/resume/run-once/log/delete surface. Heartbeats deliberately do not.

## Waiting

Agents take time — 10–30+ minutes is routine. Favor asynchronous workflows.

An agent-scoped `create_agent` subscribes you to your new subagent by default. A subscription reports when the agent settles, errors, needs input, or closes while active, including across hosts.
`send_agent_prompt` does not subscribe you: check `subscribed` in its response and call `subscribe_agent` (with the agent's `serverId` when it is on another host) before relying on a notification.
Once subscribed, finish your turn and wait for the notification instead of polling.

## CLI semantics

The CLI and tools use the same ownership semantics even where their syntax differs:

```bash
amble-foundation workspace create --isolation worktree --mode branch-off --new-branch fix-x --base origin/main
amble-foundation workspace create --isolation worktree --mode checkout-branch --branch existing-work
amble-foundation workspace create --isolation worktree --mode checkout-pr --pr-number 42
amble-foundation run --provider <provider>/<model> --workspace <workspace-id> "<prompt>"
amble-foundation run --provider <provider>/<model> --new-workspace worktree --worktree-mode branch-off --new-branch fix-x --base origin/main "<prompt>"
amble-foundation run --provider <provider> --workspace <workspace-id> "<prompt>"
amble-foundation send <agent-id> "<follow-up>"
amble-foundation ls
amble-foundation schedule create --cron "*/15 * * * *" "ping main build"
amble-foundation heartbeat create --cron "*/15 * * * *" "check the build"
```

Discover with `amble-foundation --help` and `amble-foundation <cmd> --help`.

For product questions, setup, logs, version problems, or troubleshooting, use the **amble-help** skill.
