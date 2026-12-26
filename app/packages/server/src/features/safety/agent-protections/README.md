# Agent protections

Limits on what an agent may do to other agents, their permission requests, schedules and labels
through Amble's agent tools. Each has an Owner switch. By default the provider's own safety settings
decide what an agent gives its helpers; the Owner can turn the stricter rules on.

| Key                     | Default | While on                                                                                                        |
| ----------------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `limitHelperFreedom`    | off     | An agent cannot create or reconfigure a helper, here or on another computer, with fewer approvals than its own. |
| `manageOwnAgentsOnly`   | off     | An agent changes the settings of itself and the agents it started.                                              |
| `approveOwnAgentsOnly`  | on      | An agent answers permission requests only from agents it started, and cannot grant more than its own mode.      |
| `protectOwnerSchedules` | off     | An agent cannot edit, resume or run a schedule that would act with fewer approvals than its own.                |
| `protectInternalLabels` | on      | An agent cannot write `paseo.*` or `lyre.*` labels itself.                                                      |

An agent can never give itself more freedom, whatever the switches say.

- `gate.ts` applies the switches to agent callers only. People using the app or CLI are unaffected.
- The lineage and mode ceiling rules are in `server/agent/agent-caller-policy.ts`.
- `agent-mode-guard` follows `limitHelperFreedom` for what an agent gives another agent. Its other
  checks, the permission ceiling stored on agent-created schedules, Amble Routing's ceiling and the
  orchestration permission level apply whatever the switches say.
- `settings.ts` keeps `agent-protections.json` in the Amble home. No file, or no saved value for a
  switch, means its default. A saved `false` is off and any other saved value is on. A damaged file
  means every switch is on. Reading and writing need `daemon.manage`.

## Limits

- `manageOwnAgentsOnly` covers settings, mode and account changes. It does not cover cancel,
  archive or kill.
- Who-started-whom labels stay blocked while `manageOwnAgentsOnly` or `approveOwnAgentsOnly` is
  on, even with `protectInternalLabels` off, because both rely on them.
  `lyre.dispatch.ownership` is the one `lyre.*` label agents may set.
- An agent may still answer an ordinary one-time request from its own helper.
- These are tool-level rules, not a sandbox: an agent with shell access as the same operating
  system user can act as that user.
