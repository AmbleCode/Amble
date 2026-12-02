# Channel prompts

Private one-time-code prompts and approval cards for chat turns (ADR-0195).

- `broker.ts` is the only place that binds a prompt to the turn's author. Adapters present; they never decide who may answer.
- Adapters: `integrations/chat-platforms/{discord,telegram}-prompts.ts`, `integrations/slack/socket-prompts.ts`.
- Rules: Owner-only before parsing; the code goes to `consume` and is never logged, stored or sent to the model; every failure path emits a `CHANNEL_CODE_*` code.
- Tier 2: the code transits the chat platform. Say so; do not claim more.
- A sender the owner marked as a bot may deny the request its own message raised, but approves it only
  when it is also listed as an approver. Other tools make this an opt-in for every requester
  (`approvals.approvers_only`); Amble applies it to marked bots always and has no setting that stops a
  person approving their own request.

Settled cards (ADR-0201): a settled card is rewritten to one resolved line
(`settledCardText`) instead of being deleted; WhatsApp uses reply buttons and Matrix reactions, both turned into the typed
answer in `integrations/chat-platforms/extra-common.ts`.

Approval detail (owner decision 2026-11-25, ADR-0201 item 5): a request longer than one card (600 characters) is sent first
as up to eight ordered plain-text parts of 1,500 characters (12,000 total), with mentions defused. The card follows, and
Approve is offered only after every part was delivered. A failed part sets `denyOnly` and reports
`CHANNEL_CODE_APPROVAL_DETAIL_FAILED`. A request over 12,000 characters still offers Approve, with an explicit warning in the
last part and on the card that part is not shown and must be read in Amble. The execution adapters pass the full redacted
description; they no longer cut it at 400 characters. The 600-character card text, the 200-character title and the
provider adapters' redaction are the remaining presentation limits: the title cut shows less than the full title, and a
description over 256,000 characters is truncated by the redactor before the broker can count it. Approval descriptions
are normally far below that.
