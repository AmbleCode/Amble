# Host queue additions

The chat's Queue is the host's message queue (`agent-queue/`, `composer/queue/`). This folder
holds only what Amble adds around it. It is not a second queue: anything the host can hold, the
host holds.

- `pending.ts`: asks the host whether a chat still has a waiting message, so bulk archiving
  leaves it open.
