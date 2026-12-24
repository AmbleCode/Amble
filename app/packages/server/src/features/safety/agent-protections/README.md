# Agent protections

Limits on what an agent may do to other agents, their permission requests, schedules and labels
through Amble's agent tools. Each has an Owner switch; all are on by default.

| Key                     | While on                                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| `limitHelperFreedom`    | An agent cannot create or reconfigure a helper, here or on another computer, with fewer approvals than its own. |
| `manageOwnAgentsOnly`   | An agent changes the settings of itself and the agents it started.                                              |
| `approveOwnAgentsOnly`  | An agent answers permission requests only from agents it started, and cannot grant more than its own mode.      |
| `protectOwnerSchedules` | An agent cannot edit, resume or run a schedule that would act with fewer approvals than its own.                |
| `protectInternalLabels` | An agent cannot write `amble.*` or `amble.*` labels itself.                                                      |

- `gate.ts` applies the switches to agent callers only. People using the app or CLI are unaffected.
- The lineage and mode ceiling rules are in `server/agent/agent-caller-policy.ts`.
- `agent-mode-guard` is separate and applies whatever the switches say.
- `settings.ts` keeps `agent-protections.json` in the Amble home. A missing or unreadable file, or
  any value other than `false`, means on. Reading and writing need `daemon.manage`.

## Limits

- `manageOwnAgentsOnly` covers settings, mode and account changes. It does not cover cancel,
  archive or kill.
- Who-started-whom labels stay blocked while `manageOwnAgentsOnly` or `approveOwnAgentsOnly` is
  on, even with `protectInternalLabels` off, because both rely on them.
  `amble.dispatch.ownership` is the one `amble.*` label agents may set.
- An agent may still answer an ordinary one-time request from its own helper.
- These are tool-level rules, not a sandbox: an agent with shell access as the same operating
  system user can act as that user.
