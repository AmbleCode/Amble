# Bot schedule helpers

The Specialist workflows page was retired on 2026-11-25. What remains here is small and has no UI:

- `target.ts`: the exact saved conversation target (`botsConversationTarget`), the fresh host
  fetch that validates it (`validateBotsConversationTarget`) and fixed safe error text
  (`botsWorkflowError`).
- `schedule-enrollment.ts`: `prepareBotsSchedule` registers the exact conversation with the host
  Song runtime (`enroll_agent`) before an explicit scheduling action. A missing host or client
  capability throws `SONG_SCHEDULE_HOST_UPDATE_REQUIRED`; a result that is not `confirmed` blocks
  the action. Registration keeps pause, model and permission state. Creating a Bot schedule
  (Run frequency, check-ins, event triggers) and Resume or Run now in Scheduled & activity call it.
- `exact-stop.ts` and `schedule-cancellation.ts`: `stopExactBotsScheduleRun` sends only
  `scheduleId` and `runId` after revalidating the host, the receipt and the advertised
  `features.scheduleRunCancellation`. It is used by the Responsibilities composition. A bounded
  in-memory latch (256 entries, no timers, no persistence) keeps a pending or uncertain stop from
  being retried; `settled` means the native run ended, not that cancellation caused it.

Stopping an ordinary conversation turn is Stop in the conversation composer. Bot schedules are
managed in Scheduled & activity (`../utility-pages/`), the Slack specialist association in
Connections (`../connections/slack-association.tsx`).
