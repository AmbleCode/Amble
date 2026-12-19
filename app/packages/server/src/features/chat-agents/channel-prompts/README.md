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
last part and on the card that part is not shown and must be read in Amble.

What a card says comes from `approval-card.ts`, shared by the Slack and channel execution adapters. It is an allowlist:
the tool's name, plus a redacted shell command (cut at 1,500 characters) or a file path. The provider's title, description
and tool input are never posted. Anything else reads "Open Amble to see the full request."

A command can be approved from chat only when the card shows all of it (owner request, 2026-12-16). A heredoc or length cut, a
redaction, a local path replaced by the chat text filter, characters a platform strips or cuts on the way out (`showsWhole`: IRC, SMS, LINE), or an invisible or direction-changing character sets `denyOnly`: the
card offers Deny and points to Amble. Each chat app must show the text exactly: `integrations/chat-platforms/approval-text.ts`
puts it in a code block where markdown would change it, and denies only where there is no dependable literal form. A request that carries a command outside a shell detail is deny-only too. File edits and
other tools show no contents by design and keep their buttons.
