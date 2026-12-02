# Schedules of a removed chat sender

Owner decision, 2026-11-30: removing a person from a chat connection stops the schedules their
conversations created. This is a best effort with the gaps below, not a guarantee. After removing
someone, check Schedules.

When a connection removal is detected, the active schedules that trace back to the affected
conversations are **paused**. Paused, not deleted: the Owner can read, resume or delete each one.
Traced: schedules the conversation agent created or targets, those of its sub-agents, and those of
agents started by its scheduled runs. Re-adding the person resumes nothing.

Detected: removing a user or chat from the allowed lists, turning direct or group messages to
disabled, and removing the connection.

The host keeps `channel-agent/sender-schedules.json`: which person each conversation agent belongs
to, which agent created each schedule, and any recorded removal not yet finished (retried at
start).

A conversation with no recorded person, because it has had no message since this was added, is
treated as removed when its connection loses anyone.

## Not covered

Removals that can be missed or undone (independent security review, 2026-11-30; not fixed):

- **A removal can be lost for good.** It is recorded only after the connection change has been saved
  and applied. A crash, a failed authority check or a failed read or save in between skips it, and
  making the same change again does nothing.
- **Some removals are not detected.** Removing someone through sender rules, and changing direct
  messages from pairing to allow list (which drops senders whose chat is not listed).
- **Paused schedules can come back.** Sub-agents and scheduled runs already in progress are not
  stopped and can create new schedules afterwards. Resume, Run once and creating a schedule with the
  same name still work on new-agent schedules, from any agent that is not a coordinator.
- **A damaged record file fails open.** The next save replaces it, so who created each schedule is
  lost and those new-agent schedules keep running.

Not covered at all:

- Agent-to-agent (A2A) peers: removing a peer pauses nothing, including for project peers.
- Slack connections: neither removing one nor narrowing it pauses anything.
- Disabling a connection pauses nothing.
- Detached agents: they carry no parent, so their schedules are not traced.
- A schedule replaced under the same name keeps its first creator, so a removed person's new prompt
  can survive under someone else's name.
- Schedules created before this change whose target is not the conversation or one of its
  sub-agents (their creator was never recorded).
- Schedules made outside the Amble agent tools, such as the CLI run from an agent's shell.
- Edits a conversation makes to a schedule someone else created.
- Connections that send to a Bot: that conversation is the Bot's own, shared with the Owner.
