# Standing intents

A person tells an Amble agent in a chat, or a Bot in Amble itself: "when the launch checklist comes up, remind me to confirm
the rollback owner." The host keeps that as a standing intent. When a later message from that
person matches its words, scope and limits, a short reminder is placed before the agent's reply.

This is not a clock schedule. No model is called to match, nothing leaves the computer and no
hosted service is involved.

## Files

- `model.ts`: the stored row, scope encoding, word matching and the bounded reminder block.
- `store.ts`: the host store (`<paseoHome>/channel-agent/standing-intents.json`) and the matching
  kernel: create, list, cancel and match. Expiry and cooldown are applied on every operation.
- `host.ts`: joins the store to a chat turn. It places the reminder and holds the turn's identity
  for the tool only while that turn runs.
- `tool.ts`: the `standing_intent` agent tool (`create`, `list`, `cancel`).
- `owner.ts`: the Owner's list and cancel, served on `bot.knowledge.request` as `intent_list` and
  `intent_cancel`. No agent tool reaches it.

## Rules

- Matching runs once per admitted person's message, after the connection's access policy and
  authorization, before the agent replies. A message from another bot never matches. A store
  failure never blocks the reply.
- A keyword entry matches when every word in it is a whole word of the message (case and Unicode
  normalization ignored). Chinese, Japanese and Korean words match as literal text. An intent fires
  when any one of its entries matches.
- Defaults: cooldown 24 hours, 3 fires, expiry 90 days. A fired intent re-arms after its cooldown,
  is `done` when its fires are used and `expired` at its expiry. Cancelling is explicit and lasting.
- At most three intents and 1,200 characters are placed before a message. An intent that does not
  fit is skipped and keeps its fire. At most 256 rows are examined per message, and each Bot or
  connection may hold 128 live intents.
- Owner key: `bot:<dotId>` for a connection that names a Bot, otherwise `connection:<id>`. It comes
  from the host, never from the model. An intent applies only inside its owner key.
- Scope: the creator's person, and this connection by default. The creator may narrow it to one chat
  or widen it to every chat of that Bot, and to anyone. Creating needs an admitted chat turn with a
  known sender. In Amble itself that is a person's own message to a Bot (sent now or from the
  queue), from a client with Publish authority: the sender is the owner, the connection is `app` and
  the conversation is that chat. An ordinary chat, a schedule or another agent has none and is
  refused.
- The agent tool lists and cancels only the calling person's own intents.
- A damaged `standing-intents.json` is kept and never replaced. Matching then does nothing and
  creating reports `STANDING_INTENT_UNREADABLE`.

## Not covered

- A message steered into a turn that is already running is not matched.
- Matching by meaning; it is words only.
- Running against a live chat platform.

Parts of `model.ts` and `store.ts` are adapted from MIT-licensed code; each file carries the
notice, and `legal/licenses/` holds the full text.
