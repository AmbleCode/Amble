# Slack host feature

Public entry: `index.ts`. Inject existing host owners through `createSlackAgentService` and `createSlackAgentExecutionAdapter`; the service owns grant state, job receipts, private conversation routing, polling and cancellation lifetime. Provider execution stays with AgentManager and project/workspace checks with remote-access.

The production broker transport lives in `integrations/slack/host-transport.ts`, exported through that integration's public entry. Shared connection shapes belong to the existing protocol package. Only authenticated daemon management composition may configure/remove a grant.

Read [the implementation and verification record](../../../../../../docs/implementation/slack-host-20261007.md) and [factory/wire contract](../../../../../../docs/implementation/slack-host-contract-20261007.md) before changing authority or durability. General chat requires the qualified native Claude tool-free profile; project providers retain existing approvals. Stop text names its original job, and old delivery failures cannot interrupt a newer turn.

## Stop and steer

`operation: "stop"` still names its target job id in `text`. A whole-message stop command
("stop", "please stop", "cancel this") from the already-authorised sender is handled the same
way on the active turn in that thread (`slack-control.ts`). A follow-up message from that sender
in the same thread while the turn is submitted steers the exact turn started by its original
job (`operation: "steer"` does the same explicitly). Only the existing connection-owner and
resource authorization checks admit a stop or steer; a different sender, Bot/app author,
reaction event (`source: "reaction"`) or edited history (`source: "edit"`) is ignored before
any store or execution change. Steering calls the provider's in-place steer with
`allowReplace: false` and `clearPendingPermissions: false`; a pending approval is reported back,
never answered by a Slack message. Providers that cannot steer fail closed with a notice.

Reaction-based steering is not implemented: Slack does not deliver reaction events to the
hosted relay contract or the current Socket Mode prompt app (its manifest has no `reactions:read`
or reaction event subscription). A relay would have to send an authenticated `source: "reaction"`
job with the actor; this host deliberately ignores those until a separately reviewed design
authorizes them.

## Relay features

The host sends `x-amble-host-features` (`SLACK_HOST_FEATURES`) with every request. A relay that
reads it lists what it has in the poll answer's `features`; an older relay ignores the header and
nothing changes.

- `bot-name`: a result may carry `botName`, so the named Bot posts under its own name.
- `dm-flat`: the relay answers in the direct message itself, so the whole DM is one
  conversation, renewed when the channel's Bot association changes.
- `teammates`: a job may list other people in the channel and whether they are away.
- `edits`: a job may carry the sender's edits of earlier messages. They are context for the next
  turn and never start, stop or steer one.

Teammates and edits are never saved with a receipt and are left out of its replay fingerprint.

## When to speak

Per-channel `whenToSpeak` in `channel-rooms` is off by default. The hosted Slack relay contract
must deliver an unmentioned channel message as a job with `mentioned: false` (and mark Bot/app
authors with `actorKind` and reactions/edits with `source`). Without that relay field an
unmentioned message never arrives, and this host does not subscribe to Slack message events
itself. For an authorised unmentioned message in a channel with `mode: "when-needed"`,
`BotsWorkflowsService.wrapSlackExecution` calls a separate tool-free classifier
(`reply-classifier.ts`, `tools: []`, bounded JSON text as untrusted data, no connection
credentials or conversation history). Any classifier error, missing model, malformed answer or
tool request fails closed with no reply. Unauthorised senders, Bot/app authors, reactions and
edited history never reach the classifier or start a run. The prompt app's Socket Mode socket
handles interactive payloads only; receiving unmentioned Slack events would need its manifest to
subscribe to message events (and the host to route them), so it is not used as a workaround.

Focused tests use `vitest.config.ts` to avoid repository dotenv setup and live providers. Run from the repository root:

```powershell
app/node_modules/.bin/vitest.cmd run --root app/packages/server --config src/features/chat-agents/slack-agent/vitest.config.ts src/features/chat-agents/slack-agent/service.test.ts src/features/chat-agents/slack-agent/execution-adapter.test.ts src/features/chat-agents/slack-agent/store.test.ts src/integrations/slack/host-transport.test.ts
```

The existing native qualification can be reused when its provider inputs remain unchanged. Combined source types, integration/security review and the release ledger belong to root.

## In-chat code prompts (ADR-0195, ADR-0197)

`prompt-apps.ts` holds the owner's own Slack app (bot token `xoxb-`, app-level token `xapp-`) per connection in a private file and runs `integrations/slack/socket-prompts.ts` over Socket Mode. The service registers each chat turn with the shared `ChannelPromptBroker` while the connection has a connected app, so `request_code` appears in the real thread. Tokens are write-only (`slack.agent.prompt-app.*`), never returned or logged, deleted with the connection and closed on dispose. Slack was not exercised live.
