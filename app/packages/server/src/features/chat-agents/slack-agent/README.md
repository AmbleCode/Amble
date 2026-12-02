# Slack host feature

Public entry: `index.ts`. Inject existing host owners through `createSlackAgentService` and `createSlackAgentExecutionAdapter`; the service owns grant state, job receipts, private conversation routing, polling and cancellation lifetime. Provider execution stays with AgentManager and project/workspace checks with remote-access.

The production broker transport lives in `integrations/slack/host-transport.ts`, exported through that integration's public entry. Shared connection shapes belong to the existing protocol package. Only authenticated daemon management composition may configure/remove a grant.

Read [the implementation and verification record](../../../../../../docs/implementation/slack-host-20261007.md) and [factory/wire contract](../../../../../../docs/implementation/slack-host-contract-20261007.md) before changing authority or durability. General chat requires the qualified native Claude tool-free profile; project providers retain existing approvals. Stop text names its original job, and old delivery failures cannot interrupt a newer turn.

Focused tests use `vitest.config.ts` to avoid repository dotenv setup and live providers. Run from the repository root:

```powershell
app/node_modules/.bin/vitest.cmd run --root app/packages/server --config src/features/chat-agents/slack-agent/vitest.config.ts src/features/chat-agents/slack-agent/service.test.ts src/features/chat-agents/slack-agent/execution-adapter.test.ts src/features/chat-agents/slack-agent/store.test.ts src/integrations/slack/host-transport.test.ts
```

The existing native qualification can be reused when its provider inputs remain unchanged. Combined source types, integration/security review and the release ledger belong to root.

## In-chat code prompts (ADR-0195, ADR-0197)

`prompt-apps.ts` holds the owner's own Slack app (bot token `xoxb-`, app-level token `xapp-`) per connection in a private file and runs `integrations/slack/socket-prompts.ts` over Socket Mode. The service registers each chat turn with the shared `ChannelPromptBroker` while the connection has a connected app, so `request_code` appears in the real thread. Tokens are write-only (`slack.agent.prompt-app.*`), never returned or logged, deleted with the connection and closed on dispose. Slack was not exercised live.
