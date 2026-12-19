# Browser press guard

Holds an agent's browser action that would buy, send or delete until the person allows it: once, for
this chat, always for the site, or deny. The daemon enforces it in the browser broker for every
`browser_*` tool call; the agent is not asked to behave.

- Before a click, key, drop, choice, upload or script, the broker sends `probe_press` to the tab's
  browser host. The host reads the page and says what would be pressed.
- `rules.ts` decides whether that is held. Anything the page or the host cannot say is held.
- An agent in a mode that asks for nothing (Bypass, Full Access, Allow All) is not held, unless the
  setting is every press or the owner turned on asking those agents too (off by default). The mode is read at each press, so switching modes takes effect at once.
- `prompts.ts` puts the card in the chat. Only an owner of the computer can allow.
- Settings are owner-only, over the local route `/api/browser-press-guard`.

Limits: what is read is what the page shows, so a page that disguises a control is not recognized.
Going to an address is not a press. Bots use their own computer approvals, not this guard. An agent
that can run shell commands on this computer is outside what the browser tools can limit.
