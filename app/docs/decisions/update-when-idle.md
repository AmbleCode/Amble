# Updates that wait for idle agents

Status: Accepted for the owner request of 2026-12-30. Target release 0.2.10.

## Question

Can a host update Amble without stopping running agents? Hosts on remote machines may need to
work around the clock.

## Finding

Not today. Every provider process is a child of the daemon and talks to it over pipes, so ending
the daemon ends the turn, its permission questions, its MCP servers and its background tasks, on
Windows, macOS and Linux alike. Terminals already survive (see [terminal-worker](../terminal-worker.md)),
and restart recovery starts a new turn for work that was cut off. Updating a phone or another
client never touches a remote host.

## Decision

A host setting, `daemon.updateWhenIdle`, off by default: **Wait for agents before updating**.

- An update asked of the host (from any client) is answered with `queued` and installed once no
  agent has worked for three seconds. After an npm install the restart waits the same way.
- The desktop app holds its own install, including the automatic one, while its local host's
  agents work.
- Working means: a turn starting or running, an unanswered permission question, or background
  work the host still waits on.
- Switching the setting off cancels a waiting update.

It defers the restart. It does not keep agents alive through one; where `agent-survival.md` does,
the host's own update no longer waits for that agent.

## Source

Paseo (getpaseo/paseo, Apache-2.0), pull request #13444 "update once agents finish" by
echochamber, closed unmerged: `packages/app/src/desktop/updates/idle-install-scheduler.ts` and
`active-agents.ts`. Amble adds the host-side queue and the setting.

## Not chosen

- **Provider processes that outlive the daemon.** Paseo pull request #15346 (open) does this for
  Claude, Codex, OpenCode and hosted ACP, on Linux and macOS only. It rewrites provider process
  ownership; take it through a Paseo intake once it merges.
- **A new daemon beside the old one while turns drain.** Two daemons would share one data
  directory and one port.

## Limits

- A host that always has a working agent never updates until the setting is switched off.
- A waiting update is held in memory. A restart or crash forgets it.
- Restart, stop, reboot, a manual `npm install` and a manually run installer are not held.
- Between clicking Update and the desktop app's restart, a turn that starts during the download
  is cut off and left to restart recovery.
- Terminals and workspace scripts are not counted as work.
