# Bot proactivity

How a Bot works when nobody has just asked: the wording every Bot is given (`guidance.ts`), and
the person's own settings for it (`settings.ts`, `tool.ts`).

- The wording is part of `botsAssistantSystemPrompt`. It names three aims (be worth opening, take
  work off the person's plate, bring what they did not expect), tells a Bot to follow a request
  through in the same reply, and tells a scheduled look to find the one thing worth attention or
  send nothing. It adds no limit of its own: Amble's existing approvals still ask before sends,
  deletes and spending.
- `proactivity_settings` reads or updates one owner record at
  `<home>/bot/proactivity/settings.json`: `enabled`, `wantsToHear`, `doNotWantToHear`, `style`,
  `allowedWithoutAsking`. Bots read it when a run starts, so a change reaches Bots that already
  exist. Recording a preference grants no permission.
- Repeat suppression, quiet hours and the "awaiting the person" rule stay in
  `features/work-tracking/proactive-nudges` (`send_nudge`).
- The wording is Amble's own, written after the owner approved an exception to the open-source
  source rule on 2026-12-23. It copies no text from another product.
