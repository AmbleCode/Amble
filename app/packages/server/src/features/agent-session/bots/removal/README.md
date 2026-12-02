# Bots schedule removal

Host policy for the schedules of a Bot that is actually removed. `createBotsScheduleRemoval`
takes the ordinary schedule list, a host-only `deleteForAgent`, and the agent records, then:

- **deleteForDot**: finds every agent carrying the Bot's `dotId` (including archived agents),
  deletes all schedules that target them, re-reads, and throws
  `CHORDS_BOT_SCHEDULE_REMOVAL_FAILED` if anything remains. Callers only reach this from a real
  removal (`remove_bot`, the app's delete action, or deleting the canonical agent).
- **listForDot**: read-only preview of what that removal would delete.
- **listOrphaned**: read-only inventory of schedules that target an agent whose Bot row is gone, or
  an agent that no longer exists. Startup logs the ids once. Nothing here deletes them.

Archive, pause, `CHORDS_BOT_NOT_SYNCED` and an offline computer never call `deleteForDot`.
Schedules left from earlier removals stay in the ordinary schedule inventory for the owner.
