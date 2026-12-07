# Host queue additions

The host's message queue lives in `server/agent/agent-messages`. This folder holds only what
Amble adds around it, wired through small hook points; it never keeps a queue of its own.

- `retry.ts`: a queued message whose delivery fails stays queued and holds the queue. This
  releases it again after 5, 20 and 60 seconds, only while the agent is idle, and drops it only
  when the conversation already shows it.
