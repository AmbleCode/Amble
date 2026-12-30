# Rules learned from the owner's corrections

Public entry: `index.ts`. Proposal only: a rule reaches a Bot's turns solely through the owner's
`approve`. No agent tool exists for any of this.

- **Off until the owner turns it on**, per Bot, from the Bot's Skills sheet. While off, no message
  is read, no model is called and nothing is stored.
- Only messages the owner sends (`AgentRunOptions.ownerMessage`) are checked, one tool-free call
  each with the chat's own provider and model, at most 40 a day per computer. The call sees the
  end of the Bot's last reply, the message and the kinds of mistake already noted, all as data.
- The first correction of a kind is only noted. The second makes a suggestion, with both of the
  owner's messages as evidence; the quoted words are the host's copy, never the model's.
- A suggested rule with a date, address, handle, link, credential or skill-guard finding is not
  shown. The owner may edit the wording when approving.
- Dismissed and removed kinds are remembered and not suggested again.
- Approved rules (at most 20 per Bot) are added to that Bot's turns by the agent manager.
- State: `<paseoHome>/bot/corrections/state.json`. RPC: `bot.corrections` (`daemon.manage`).
