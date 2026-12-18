# Who a Bot can hand work to

The Owner sets, per Bot, **Default**, **No one** or **Only these Bots** ("Can hand work to" in Bot
settings). The rule is host state (`<paseoHome>/bot/bots/handoff-rules.json`), read and written
only through the Owner's `bot.bots.request` actions `handoff_rule` / `set_handoff_rule`. No agent
tool reaches it. It only narrows: every existing allowlist, depth and cap still applies.

- `gate.ts`: who one caller may send to. A Bot's helper agents are under the Bot's rule.
- `hardening.ts` applies the gate to the hand-off allowlist (`handoff_to_bot`, `@Name` replies).
- `tool-guard.ts` applies it to the other tools that pass work on: `send_agent_prompt`,
  `respond_to_permission`, `cross_host_agent` writes, changed schedules. A limited Bot also cannot
  create a Bot or a new-agent schedule, or a detached or remote helper.
- An unreadable rules file blocks every Bot until it is fixed or removed. No rules: nothing changes.

Not covered: a Bot with shell access acting as the computer's user (the `amble` CLI, editing
files). Each computer keeps and enforces its own copy.

Tests: `npx vitest run src/features/agent-session/bots/handoff-rules`.
