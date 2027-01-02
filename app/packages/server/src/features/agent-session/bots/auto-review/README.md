# Bot auto-review

Owner-only smart review for a Bot action that would otherwise ask (ADR-0338). Adapted from
MIT-licensed work, Copyright (c) 2025 Nous Research:
`ab7e19a761e0ef52ef0d1c5f0417c5784c653446` (MIT).

- `contracts.ts`: the bounded request, three verdicts, the status and the log record.
- `request.ts`: the untrusted-action warning and three rules, one-word parser, guidance check.
- `service.ts`: the Reviewer. Manual by default; approve/deny/escalate; decision written before it
  takes effect; per-Bot consecutive-denial breaker at 3.
- `store.ts`: `settings.json` and `guidance.json`, 0600 and atomic. A missing, invalid or
  previous-release file reads as Manual.
- `log.ts`: append-only hash chain and anchor (`decisions.log`, `head.json`).
- `rpc.ts`: Owner-only `autoreview_*` actions on `bot.computer.request`.
- `provider.ts`: the Owner's configured provider list and the no-tool call.

The reviewer is consulted from `bots/computer-actions` and `bots/connections` only after layers 1
to 3 of the approval order have already run. It is never consulted for an always-ask kind or a
credential hand-off. A failure is an ordinary ask.

## What it reviews (ADR-0492)

`targets.json` holds four switches: Bot actions (on by default), nudges, background looks and
check against sources (off by default). It is kept apart from `settings.json`, so turning
auto-review off keeps the choices.

`message.ts` checks a message against the person's "don't tell me" entries and muted topics, and
with sources on, against the tool results the Bot read. It answers send or hold with a reason. No
model, a failure, a timeout or an unclear answer sends the message marked as not checked.
Nudges are checked in `work-tracking/proactive-nudges`; a look's reply is held off the timeline by
`server/agent/reply-hold.ts`. Amble permissions (ADR-0487) does not affect these message checks.
The idea is adapted from MrNutellaKeks/hermes-afterthought (MIT).
