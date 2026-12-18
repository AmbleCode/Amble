# Chords bot escalation and handoff

Public entry: `index.ts`. Pure, dependency-injected policy and service modules; no tool is
registered here. The host registers them through `registerBotAgentToolsInScope` (`ask_person`,
`handoff_to_bot`) with ports built in `bot-agent-tools/hardening.ts`.

## ask_person (`escalation.ts`)

`BotEscalationService.askPerson(callerAgentId, input)` is the always-available safe exit for a
stuck bot. The input schema (`AskPersonInputSchema`, strict) has no destination field, so a bot
can only address the owner's own visible conversation, which the host resolves through
`EscalationPorts.resolveTarget`. A non-owner-visible conversation fails closed. The service
raises needs-input through `raiseNeedsInput`, which the integration must back with the existing
notification and Activity "Needs your input" owners. It records `escalated` or
`escalation_failed` (`ESCALATION_DENIED`, `_NO_CONVERSATION`, `_NOT_OWNER_VISIBLE`,
`_RAISE_FAILED`). Runtime failures return an outcome; only invalid input throws.

## Handoff (`handoff-policy.ts`, `handoff-service.ts`)

Model supplies `{targetAgentId, task, constraints?, expectedAnswerShape?, attachments?}` only. The
optional files are inline content (text or base64): up to eight accepted image, PDF, Office or
text files, 8 MB each and 16 MB total, stored under the host's uploads root and delivered as the
addressed bot's message attachments. The host never reads a path on the sender's computer for a
handoff. The host owns:
the target allowlist (`BotHandoffPolicy.allowedTargetAgentIds`), `maxDepth`
(`BOT_HANDOFF_MAX_DEPTH`, 0 disables, parse with `parseBotHandoffMaxDepth`), `maxPerRun`,
asker identity (stamped into `BotHandoffEnvelope`), depth, and reply location (the addressed
bot's own conversation, returned as `replyConversationId`). Caps and oversize inputs refuse
with a typed `BotHandoffError`; nothing is truncated. Refused and failed hops are announced in
the originating conversation. A hop counts toward the run cap only after delivery succeeds.
`findAssignment` lets the integration reuse an existing assignment for follow-ups.

**Project Coordinators** (`coordinator-scope.ts`) delegate only to their project's member bots. The
host narrows the allowlist from the saved Bots document; a Coordinator whose project cannot be
read is refused every target. Other bots keep the ordinary allowlist.

**The Owner's rule** (`../handoff-rules`) can narrow any Bot's allowlist further, never widen it.

### Exchange chain (`handoff-chain.ts`)

The per-run cap and `maxDepth` bound one run. A completion notice starts a new run for the asker
with depth 0 and no hops, so two bots could pass work back and forth with neither cap tripping.
`BotHandoffChain` remembers the exchange across runs, keyed by the root asker (the bot itself, or
the root recorded on the depth stamp when the caller was asked). It is host state; only the task
text is read from the model, and only to hash it.

- Cap: `BOT_HANDOFF_MAX_CHAIN` handoffs per exchange, default 6, positive integers only
  (`BOT_HANDOFF_CHAIN_EXCEEDED`).
- Duplicate: the same task (whitespace-normalized, case-sensitive) to the same bot twice in one
  exchange (`BOT_HANDOFF_DUPLICATE`).
- Asked-by: a bot that was asked cannot hand back to the bot that asked it
  (`BOT_HANDOFF_REPLY_TO_ASKER`, in `evaluateBotHandoff`). It answers in its reply.
- A hop and its ask are reserved before delivery and given back if delivery fails, so a retry is
  neither a duplicate nor another hop.
- An exchange nobody extends for 10 minutes is over. The host does not yet learn when a person
  speaks to the root bot, because the run-start path is core code; `BotHandoffChain.reset(root)`
  is the hook for that and has no caller yet. Until then a person who keeps delegating to the same
  bot inside the window can meet the cap and is told to finish and report.
- Refusals are announced in the origin conversation like the others. They are not written to the
  run audit.

See
`docs/analysis/hermes-bot-mode-20261121/proposal.md`.

The host also asks its finish-subscription owner for one completion notice per delivered
handoff (`ChordsBotHardeningDeps.subscribeFinish`, wired in `bootstrap.ts` in peer mode). The
asking bot receives the target's status and last reply, and a pending permission is reported
as waiting for the person, never as a request the asker may answer. A notice failure does not
fail the handoff.

## Registration points (for the integration worker)

Register inside `registerBotAgentToolsInScope` (`../bot-agent-tools/tools.ts`), after the
`if (!scope.agentSchemas || !port || scope.voiceOnly) return;` guard, so both tools inherit the
caller binding (`caller()`), the voice-only exclusion and the Manager/Slack catalog exclusions.
Do not register `ask_person` or the handoff tool outside that function.

1. Add `escalation?: BotEscalationService` and `handoff?: BotHandoffService` to
   `BotsAgentToolsPort`; construct them in the host bootstrap (`bootstrap.ts`) with ports bound
   to the notification/Activity owners, `port.authorize`, `port.candidates` and the existing
   assignment/agent-send paths. Read `BOT_HANDOFF_MAX_DEPTH` once there.
2. Register `ask_person` (schema `AskPersonInputSchema`) and the handoff tool (schema
   `BotHandoffRequestSchema`). `ask_person` should be registered for every Chords bot caller,
   even when `port.assignments` is absent (before the `if (!port.assignments) return;` line).
   Both must authorize the caller as a Chords bot via `readBotAgentDescriptor` on its labels.
3. Add the names to `paseo-tools.ts` catalog entries and any tool allowlists/redaction lists.
4. `context()` must derive depth/run counters from host state, never from tool arguments.

Tests: `npx vitest run src/features/agent-session/bots/bot-escalation/escalation.test.ts` and `handoff.test.ts`.

## Owner handoff recovery

Every delivered or failed handoff is recorded in the host's handoff ledger
(`../handoff-recovery/`), and the Owner gets a waiting list with **Retry**, **Pause/Continue** and
**Give to another Bot**. Retry and reassign call `ChordsBotHardening.recoverHandoff`, which applies
the same allowlist, Coordinator scope, authorization, depth and exchange cap; the Owner must
acknowledge work the target already ran. A repeated action id or a stale revision never sends
twice.

## `@Name` in a reply (Stage 9, ADR-0186)

`ChordsBotHardening.handoffFromReply(caller, runId, request)` runs this same service for a reply that has already finished, with the reply's own run
bound for the per-run cap and the depth stamp. `../room/reply-handoff.ts` calls it for `@Name, task` lines of a Bot of a Project room and adds only the
same-room filter and its own bounds (2 per reply, 10 per room per 10 minutes); every rule above applies unchanged.
