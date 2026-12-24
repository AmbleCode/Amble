# Bot proactivity

How a Bot works when nobody has just asked: the wording every Bot is given (`guidance.ts`), and
the person's own settings for it (`settings.ts`, `tool.ts`).

- The proactivity wording is not here. It is in `@getpaseo/protocol/bot-proactivity-guidance`, shared
  by the live Bot prompt and the shared Bots module (see `agent-tools/proactivity-guidance.ts`).
  `guidance.ts` only adds what depends on the settings tool.
- `proactivity_settings` reads or updates one owner record at
  `<home>/bot/proactivity/settings.json`: `enabled`, `wantsToHear`, `doNotWantToHear`, `style`,
  `allowedWithoutAsking`. Bots read it when a run starts, so a change reaches Bots that already
  exist. Recording a preference grants no permission.
- `looks.ts` is the background trigger. Every 10 minutes it checks whether the local time is inside
  a look window (morning 08-12, afternoon 13-17, evening 18-22) the person's `lookTimes` include
  (default: morning). Each Bot gets at most one look per day and window, three Bots per pass, as an
  ordinary audited turn through the same admission and authority checks as a run reflection. A
  paused runtime, a busy Bot or an unauthorized Bot is skipped. The look prompt asks for the one
  thing worth attention or the line "Nothing new."
- `rpc.ts` serves the owner-only `bot.proactivity.request` (`daemon.manage`), advertised as
  `server_info.features.botProactivity`; the app panel is `hermes/proactivity-panel.tsx`
  ("Proactive Bots" in Bot settings).
- Repeat suppression, quiet hours and the "awaiting the person" rule stay in
  `features/work-tracking/proactive-nudges` (`send_nudge`).
- The feature is an owner-approved exception to the open-source-source rule (2026-12-23); the
  wording is Amble's own and copies no text from another product.
