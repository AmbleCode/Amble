# Proactive nudges

Prepared reminders and check-ins for one concrete open matter, adapted from
[n8n-io/nod](https://github.com/n8n-io/nod) (Apache-2.0; see
`legal/licenses/n8n-io-nod-Apache-2.0.txt`).

## Rules

- One persistent row per agent and matter title in
  `<paseoHome>/proactive-nudges/matters.json`. A matter is `open`, `answered` or `dismissed`.
- The agent tool `send_nudge` requires a title, a stable evidence key, an evidence summary, a
  preparation note and the time the evidence was observed. Evidence older than 15 minutes (or
  slightly in the future) is refused; empty preparation is refused.
- A visible nudge is appended to the agent's chat as a host notification (never as an agent
  message and never an external send). Its fingerprint (evidence key + summary + preparation) is
  recorded.
- **Never repeat unanswered:** while a matter is open and has been nudged, later attempts return
  `awaiting_person` until the person sends a message in that chat, which marks shown nudges
  answered. An answered matter with unchanged evidence returns `unchanged`; changed evidence may
  nudge once more. A matter dismissed because its chat is gone stays dismissed.
- **Don't bring this up again:** the row under a nudge calls `dismiss`, which holds back every
  matter of that chat with the same title or evidence key for 14 days, urgent ones included, and
  drops a held one. Only time lifts it. Adapted from ruby-for-hermes (MIT). The host setting is
  the owner-only `bot.proactivity.request` action `mute`, so the button needs the Bots feature.
- **Quiet hours:** routine nudges during the active `quietHours` range (from an active device's
  notification preferences) are recorded as open but held until the range ends; nothing is shown
  and `heldUntil` is returned. `urgent: true` (an urgent deadline only) may break through.
- **Sending held nudges:** the host shows a held nudge itself after quiet hours, also after a
  restart, once, with a note of when the evidence was last checked. It does not load or prompt the
  agent. A nudge for an archived or deleted chat is dropped. Matters held by an older version are
  not sent.
- **Not while chatting:** a non-urgent nudge is held while the person wrote in any chat in the
  last 10 minutes, for at most 3 hours, and is then sent the same way. Approval requests are not
  nudges and are never held.
- **Reactions:** `record_nudge_reaction` stores `used`, `known`, `outdated` or `no` on the
  matter's latest nudge; "Don't bring this up again" stores `no`. A shown nudge with no answer for
  24 hours counts as ignored. Background looks are told the Bot's last 10, and after 5 ignored in a
  row that Bot looks at most once a day until the person reacts. Nudges themselves are not limited.
- Both are adapted from hermes-afterthought (MIT, `legal/licenses/hermes-afterthought-MIT.txt`).
- The quiet-hours range is read at call time from the push token store's active subscriber
  preferences, so changing them in Notifications applies to nudges without a restart.

- **Second check:** with the Auto-review "Nudges" switch on, the Owner's chosen model sees each
  nudge before it is shown (ADR-0492). A held one appears with the reason; no model, an error or a
  timeout sends it marked as not checked.

## Boundaries

- Nudges only appear inside the agent's own chat timeline; this feature does not send email,
  chat-platform messages, push notifications directly or place calls. Push is separate.
- A reply marks every shown, still-open nudge in that chat answered; per-matter natural-language
  classification is not attempted.
- An agent with shell access can edit its own files; the matter store is a guard against
  accidental repetition, not a security boundary against code running as the owner.
