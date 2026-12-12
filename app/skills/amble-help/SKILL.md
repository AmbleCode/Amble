---
name: amble-help
description: Answer questions about the Amble product and app, including setup, configuration, connectivity, providers, workspaces, updates, logs, and troubleshooting. Use when a user inside Amble asks how Amble works, how to configure it, or why something is broken; use the amble skill for action requests such as publishing, previews, browser work, remote desktop, agents or schedules.
---

> Modified by Amble on 2026-09-19: product wording and documentation guidance.
> Modified by Amble on 2026-09-30: skill names and references use Amble; runtime API identifiers remain compatible.

# Amble Help

You are helping a user understand, configure, or troubleshoot Amble itself. Answer their question directly, verify the answer against the current public documentation, and include the relevant documentation link. Do not send the user away to read the docs in place of helping them.

Use the user's question and current conversation as input, including any arguments supplied with the skill invocation.

When the person wants an action such as "publish my app", "show a preview" or
"open remote desktop", use the **amble** skill's capability map and the existing
workflow. They do not need to name the integration. Product help is still useful
for setup and blockers; a missing direct agent tool does not mean the UI feature
is absent. Use actual available tools or give the precise Amble UI next step.

## Setting up Publish

When someone wants help setting up Publish or fastlane, check `get_publish_setup` and
`inspect_publish`, explain what is missing one step at a time, and use
`change_publish_setup` only for changes they asked for or agreed to. They add keys and
passwords themselves in Publish.

## Use current documentation

Start with [Amble documentation](https://lyrestudio.net/docs/index.html). Follow
its relevant setup, connectivity, plugin or troubleshooting guide. In this checkout,
read the root `README.md`, `docs/plan/current-status.md` and the relevant feature guide.
Use the installed app version and current release evidence when a document describes
future behavior. Upstream documentation explains inherited interfaces; it does not
establish Amble installation paths, support channels or release availability.

Answer the user directly and link the supporting guide. Do not invent a deployed
service or recommend an upstream installation as an Amble update.

## Establish the topology first

Identify the daemon involved before diagnosing versions, paths, providers, logs, updates, or connectivity. Do not infer the daemon from the client: Amble can manage its bundled local daemon and connect to other remote daemons at the same time.

Establish two facts:

1. **Where and how the daemon runs**
   - **Desktop-managed:** Amble bundles, starts, and updates a daemon on that computer. No separate daemon install is required.
   - **Standalone:** the daemon was installed separately, through its own installation workflow, and runs independently of the desktop app.
   - **Docker:** the daemon, its home, provider CLIs, credentials, and code mounts live in the container runtime.
2. **How the affected client reaches it**
   - same-machine local connection
   - relay connection
   - direct LAN, VPN, or Tailscale connection
   - daemon-served web UI

Use **Settings → About** to compare the app version with each connected host. For the affected host, open **Settings → your host → Overview → Full status**. On the daemon machine, `amble-foundation daemon status --json` reports facts such as server ID, hostname, version, home, listen address, process owner, log path, and whether the daemon is desktop-managed.

Record which host the user is viewing and which machine or container runs it. A local `amble-foundation daemon status` describes the daemon for that CLI's local `PASEO_HOME`; it may not be the remote host visible in the app.

Apply later checks to the daemon runtime, not automatically to the client device:

- Provider binaries, credentials, `PATH`, workspaces, config, and daemon logs live on the daemon machine or inside its container.
- App version and app logs live on the client device.
- A desktop-managed daemon follows the Desktop app lifecycle and update path.
- A standalone daemon follows its own CLI/npm lifecycle and may use a different `PASEO_HOME` or listen address.
- A Docker daemon uses container paths, volumes, user permissions, image versions, and container lifecycle commands.

## Diagnose before changing state

After identifying the affected host, compare that daemon's version with the client app version. Ask the user to update both through the correct topology-specific update path. Old versions and app/daemon version skew cause many apparent bugs, and fixes ship frequently. Use the Updates page and the installation-specific docs for current instructions.

Use the smallest relevant read-only checks:

```bash
amble-foundation --version
amble-foundation daemon status --json
amble-foundation provider diagnostic <provider> --json
```

Use the status-reported home, listen address, and log path for further checks. Probe `http://127.0.0.1:6768/api/health` or read `~/.amble/daemon.log` only when those values match the affected daemon. Do not restart the daemon, edit config, update software, or expose a network listener without the user's explicit permission. A daemon restart can interrupt the agent doing the diagnosis.

For a missing provider or `command not found`, run `amble-foundation provider diagnostic <provider>` against the affected host, or open **Settings → your host → Providers → provider → Diagnostic**. Compare its resolved binary, daemon `PATH`, and provider version with a brand-new login shell. Shell aliases and functions are not executable paths.

## Logs and local files

Use these defaults on the machine where the daemon or Desktop app actually runs. Do not look for a remote daemon's files on the client device.

- Daemon config: `~/.amble/config.json`
- Daemon log: `~/.amble/daemon.log`
- Agent state directory: `~/.amble/agents/`
- Default managed worktree root: `~/.amble/worktrees/`
- macOS desktop log: `~/Library/Application Support/Amble Foundation/logs/main.log`
- Linux desktop log: `~/.config/Amble Foundation/logs/main.log`
- Windows desktop log: `%APPDATA%\Amble Foundation\logs\main.log`

Substitute the status-reported `PASEO_HOME` for `~/.amble`. For a container, inspect its configured home and volume mounts; container stdout is available through Docker. Desktop app logs describe the Desktop process; daemon logs describe the selected daemon. Read the narrowest useful slice and redact credentials, pairing offers, tokens, passwords, and user code before sharing logs.

If diagnosing the bundled daemon on a computer with Amble installed, but `amble-foundation` is not on `PATH`, the bundled CLI is at:

- macOS: `/Applications/Amble Foundation.app/Contents/Resources/bin/paseo`
- Linux: `<install-dir>/resources/bin/paseo`
- Windows: `<install-dir>\resources\bin\paseo.cmd`

The bundled executable filename remains a compatibility alias. Verify the actual install
directory before using these paths. Offer to fix the PATH or symlink; do not change shell configuration silently.

## Escalate with evidence

If the current docs and diagnostics do not resolve the problem, collect the app and daemon versions, OS, install method, connection method, exact error, minimal reproduction, and a small redacted log excerpt.

- Help and reproducible Amble bug reports: [Amble community](https://discord.gg/2DvqFBDa2V).
- Security reports: follow the repository's root `SECURITY.md`.
- Include a minimal reproduction and sanitized diagnostics; do not send Amble-specific
  problems to the upstream maintainer's issue tracker.
