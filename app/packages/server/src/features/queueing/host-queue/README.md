# Host queue additions

The host's message queue lives in `server/agent/agent-messages`. This folder holds only what
Amble adds around it, wired through small hook points; it never keeps a queue of its own.

- `retry.ts`: a queued message whose delivery fails stays queued and holds the queue. This
  releases it again after 5, 20 and 60 seconds, only while the agent is idle, and drops it only
  when the conversation already shows it. The attempt count, next attempt time and a refused
  start are saved with the queued message, so the wait survives a daemon restart. Attempts that
  run out, a start that timed out, or saved history that cannot be read leave the message held
  for the person instead of sending it again.
- `task-mode.ts`: a person's queued message carries its task mode in its text. It is sent alone,
  with that mode as the turn's run option. Manager mode is refused: it needs the sender.
- `details.ts`: the device a queued message came from, kept beside the queue, and for the
  `/busy queue` default the sending agent and task mode, so they apply after a restart.
- `image.ts`: a waiting message's image, for devices that did not queue it.
- `turn-options.ts`: a queued message's turn gets the options and sender checks of a direct send.
