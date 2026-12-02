# Message a named Bot from chat

ADR-0350. A chat connection (Teams, text and the other chat platforms) may send its direct messages
to one existing Bot conversation instead of General chat or a project. Slack already reaches Bots
through the reviewed Bots Slack association (`agent-session/bots/workflows`), so it is not routed here.

`createChannelBotTargetExecution(base, deps)` wraps the existing chat execution. A connection without
`bot` goes to `base` unchanged. With `bot`, nothing is created or granted:

- The sender passes the existing admission, then this route's own recheck, and the chat must be direct.
- The Bot must be present, bound to the named Bot, not archived or internal, with the Bots runtime
  running. A conversation that a chat connection made is never a Bot target.
- A provider account that is not lendable needs `ownSendersOnly` and no pairing.
- The conversation must ask before acting (`botAsksFirst`); unknown modes and settings refuse.
- A busy Bot, or one waiting for an answer, starts nothing.
- The run-audit row is written first; if it fails the Bot does not run.
- The text is fenced as outside data (`wrapUntrusted`), pictures are dropped, no Owner execution actor
  is passed, approvals are never offered in chat, and the answer has memory fences stripped.
- A stop without the chat's own message id is refused, so a chat never stops the Owner's turn.

The Bots composition supplies `isBot`, `assertBotsRunning` and `audit` through
`createChannelBotTargetBinding`, because chat execution is built first. Unbound means refused.

Threat notes: `docs/security/threat-model.md`, "Messaging a Bot from chat".
