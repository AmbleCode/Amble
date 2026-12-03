# Shared chat (workspace-share)

Anyone with a link can read one chat's whole history and send messages to its agent until the link
expires or is revoked. Their messages may run commands. Decisions and threats:
[ADR-0385](../../../../../../../docs/adr/0385-shared-chat-link-follows-paseo-collab.md),
[ADR-0386](../../../../../../../docs/adr/0386-shared-chat-link-and-guest-messages.md),
[ADR-0396](../../../../../../../docs/adr/0396-shared-chats-refuse-bot-and-service-chats.md).

## Owners

| File                            | Owns                                                              |
| ------------------------------- | ----------------------------------------------------------------- |
| `service.ts`                    | Share lifecycle, guests and every authorization decision          |
| `authority.ts`                  | What the agent manager asks this feature                          |
| `owner-answer.ts`               | Which permission answers count in a shared chat                   |
| `turn-stop.ts`                  | Stopping a guest's turn, including one still starting             |
| `store.ts`                      | `$PASEO_HOME/workspace-share/shares.json` and its backup          |
| `door.ts`                       | A guest's connection on the existing encrypted LAN and relay door |
| `collab/`                       | What a guest is shown, and the wrapper around a guest's message   |
| `host-adapter.ts`, `session.ts` | Joins to the agent manager and the Owner's requests               |

## Rules that code elsewhere depends on

- A Bot's, service's or another computer's chat is never shared (ADR-0396). A new way to make such
  a chat must be recognised in `host-adapter.ts` (labels, owners) or in
  `agent-session/bots/chat-membership` (Bots records). Anything that cannot be read is refused.
- A guest connection never creates a daemon `Session`. Do not add guest operations to session
  messages.
- Every row sent to a guest goes through `service.ts`, which checks the share first. `collab/`
  decides what a row holds, and sends it as it is: nothing is masked.
- `respondToPermission` allows a request in a shared chat only with `ownerDecision`: the Owner's
  own client connection and `answeredBy: "person"` (ADR-0384). A client sets `answeredBy` only
  for a choice a person made. A new permission control in an app must set it, or it cannot allow
  anything in a shared chat. Agent, bridge and command-line code must not.
- Requests in a shared chat carry `metadata.workspaceShare`, so the app does not let an agent on
  another computer answer them.
- A client ends a share from afar by writing the `lyre.chat.visibility` label with
  `visible: false` through `updateAgentMetadata`. Do not write that label for a tab move or a
  restore.
- If the share record exists but cannot be read, no guest is let in and chats behave as unshared.

## Copied from paseo-collab

`collab/`, `protocol/src/workspace-share-{guest,names,timeline}.ts` and parts of the link, guest
messages, `door.ts` and `service.ts` come from bendavid/paseo-collab (MIT; text in
`legal/licenses/paseo-collab-bc58ca1-MIT.txt`). Each file says what it took and changed.
