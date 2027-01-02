# Browser press guard

Holds an agent's browser action that would buy, send or delete until the person allows it: once, for
this chat, always for the site, or deny. The daemon enforces it in the browser broker for every
`browser_*` tool call; the agent is not asked to behave.

- Before a click, key, drop, choice, upload or script, the broker sends `probe_press` to the tab's
  browser host. The host reads the page and says what would be pressed.
- `rules.ts` decides whether that is held. Anything the page or the host cannot say is held.
- An agent in a mode that asks for nothing (Bypass, Full Access, Allow All) is not held, unless the
  setting is every press or the owner turned on asking those agents too (off by default). The mode is read at each press, so switching modes takes effect at once.
- The owner chooses per kind what is asked (Settings). Payments, and password or verification code
  fields set to "Ask", are asked in every agent mode. Nothing here blocks a field outright.
- Detection is from what the page shows: button words, card fields, checkout and billing
  addresses, and the field's type and name. A one-click purchase elsewhere, an unusual button, a
  script on another page or a control the page disguises can get through.
- With "Amble permissions" off (the default, `../../safety/amble-permissions`) only a press that
  pays or orders is still held for the owner's own agents, while Payments is "Ask". A button or form
  sent on a page that takes a payment is held even when its words read as sending. Typing and
  scripts are not presses, so they are not held.
- `prompts.ts` puts the card in the chat. Only an owner of the computer can allow.
- Settings are owner-only, over the local route `/api/browser-press-guard`.

Limits: what is read is what the page shows, so a page that disguises a control is not recognized.
Going to an address is not a press. Bots use their own computer approvals, not this guard. An agent
that can run shell commands on this computer is outside what the browser tools can limit.

## Answers from a parent agent

Off by default, and per computer. When the owner turns on **Let parent agents answer**, an agent
may answer the browser cards of agents below it with `respond_to_permission`: once, for this chat,
or deny. Never "Always allow", never a payment card kept while Amble permissions are off (that one a
parent may only deny), never its own or a sibling's card, and never another kind of card
(sign-ins, passwords, codes, payment details, keys). Each answer is noted in the chat and logged
with the agent that gave it. It also needs one of the agent protections that keep agents from
rewriting who started whom. See `parent-answers.ts`.
