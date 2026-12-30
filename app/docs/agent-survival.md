# Agents that keep running through a restart

Off by default. The host setting is **Keep agents running through restarts**
(`agents.keepAgentsThroughRestart`). Linux and macOS only; Claude only.

## Source

Ported from [getpaseo/paseo#15346](https://github.com/getpaseo/paseo/pull/15346) by Marcel Wysocki,
head `ee0523b5b5aa59c343206f62a518179c0f5f1ca9`, Apache 2.0 (see `app/LICENSE`). The pull request
was **not merged** upstream when it was ported, so it has had no upstream review or release. When
upstream merges it, compare the merged version with this port at the next intake.

Amble's additions:

- the setting, and nothing changing while it is off;
- the handoff on a graceful restart (upstream covers only crashes: a graceful shutdown closes every
  agent);
- takeover inside Amble's restart recovery, under the same original-authority checks as a resume.

Not ported: Codex, OpenCode, ACP and plugin providers.

## How it works

A Claude process is started in its own session with its standard streams on files and a FIFO under
`$PASEO_HOME/runtime/agent-processes`. The daemon follows those files and saves how far it got. The
next daemon replays from there, and the process never notices. That directory holds agent MCP
tokens and is refused to every file client.

## What is kept and what is not

Kept, for a Claude turn or background task under way:

- the process, the same agent and turn, and output written while no daemon ran;
- a permission request that was waiting.

Not kept:

- anything on Windows, or for other providers;
- idle agents (they reopen as before);
- **Stop** of the host (`daemon stop`, SIGINT/SIGTERM to the supervisor, quitting the desktop app,
  and a desktop app update, which stops its daemon);
- a host reboot, or a service manager that kills the whole control group (systemd's default
  `KillMode=control-group` on `systemctl restart`);
- Amble tool calls made while no daemon is listening: they fail and Claude sees the error;
- Slack and channel bot turns, which are still drained before shutdown;
- a turn whose prompt was half written when the daemon died: it is ended and resumed as before.

`amble daemon restart` and a host self-update restart the worker under the same supervisor, so they
hand agents over. The supervisor itself keeps running its old code.

## Updates that wait for agents

With **Wait for agents before updating** also on, the host's own update does not wait for an agent
whose running turn is handed over. It still waits for everything else: other providers, Windows,
idle agents with background work, a turn that needs its live session, a question the daemon itself
holds, and a supervisor started before this version (restart the host once to replace it). The
desktop app's update stops its daemon, so it waits for every agent.

## Windows

Upstream uses POSIX FIFOs (`mkfifo`) and process sessions, so Windows keeps the old lifecycle. It
looks possible but is separate work: a small always-running broker that owns each process and its
pipes, reached over a named pipe (Amble's terminal worker already survives restarts this way), plus
Windows process identity and tree cleanup.

## Verification

`daemon-e2e/agent-survival.e2e.test.ts` runs the real Claude adapter against a scripted CLI:
crash, graceful restart, and setting off. It is skipped on Windows. Claude Code 2.1.358 was checked
by hand to accept the second `initialize` that a takeover sends. A takeover of a real model turn
has not been run.
