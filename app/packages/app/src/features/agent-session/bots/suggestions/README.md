# Bot suggestions in chat

A Bot's chat shows one card above the composer with everything that Bot has suggested and the
person has not decided: memories and skill drafts, from two stores (the Bots knowledge store and
the skill-authoring store). Nothing is saved until the person taps Save.

- `slot.tsx` supplies the card to `BotsConversationPanel` through the one above-composer slot in
  `panels/agent-panel.tsx`. Ordinary chats never set it. It draws nothing for a draft chat, a host
  without Bots knowledge, a person who is not the computer's owner, or when nothing waits, and it
  adds no warning of its own.
- `model.ts` is the read model and the actions. It reads on mount, focus and turn settle and after
  each action. There is no polling. A failed action keeps the person's draft.
- `card.tsx` is the card: 0 (nothing), 1 or many suggestions as one card, kind badges, where each
  came from, Save / Edit / Dismiss, an inline editor (Done / Cancel), and for a skill change the
  existing diff, scan findings and acknowledgement. A skill that was approved but has no place yet
  stays as "Approved. Choose where to save it." (`placing.tsx`: an existing editable skill, or a
  new project skill through the reviewed setup-import sheet).
- `pending-list.tsx` is the small safety-net list on the Memories and Skills pages.
- `wire.ts` is the only place that meets the wire.

Save, Edit and Dismiss use the existing owner actions:

|                                      | Save                                     | Edit                         | Dismiss                   |
| ------------------------------------ | ---------------------------------------- | ---------------------------- | ------------------------- |
| Memory (`propose_bot_learning`)      | `decide_proposal` approve                | `revise_proposal`, then Save | `decide_proposal` decline |
| Skill draft (`propose_bot_learning`) | approve, then choose a place             | `revise_proposal`, then Save | `decide_proposal` decline |
| Skill change (`propose_skill_*`)     | `approve` (digest, scan acknowledgement) | `revise`, then Save          | `reject`                  |

COMPAT(botSuggestions): Edit and the skill-authoring suggestions need a host that advertises
`server_info.features.botSuggestions`. On an older host the card shows the knowledge store's
waiting suggestions with Save and Dismiss only, and skill-authoring review stays in Settings >
AI agents > Skills.

If the agent-memory work that saves Bot memories at once (draft #237) lands, its Bot memory must
route through this card instead of saving by itself.

Design source (no code copied): the way
[NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) (MIT) lets an agent
suggest durable memories and skills from its own work. Amble differs on purpose: no auto-save.
