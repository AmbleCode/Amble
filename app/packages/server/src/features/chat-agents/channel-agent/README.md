# Chat-app conversations

`index.ts` exposes durable admission and an adapter to the existing AgentManager,
workspace provisioning and Owner authority (the Developer policy is retired, ADR-0146). Bootstrap supplies those
owners and the transport factory at `integrations/chat-platforms/index.ts`.
The separate `features/chat-agents/channel-agent-http` router owns bounded provider ingress.
Slack keeps its existing broker; the six on-demand readers keep their own owner.

Management requires `daemon.manage` for requests, responses and feature discovery.
Only a reviewed configuration enables a bot. Each configuration lists exact
platform user IDs, channel IDs and either general chat or one current project.
General chat uses Claude's existing `remoteInference` profile with native tools
disabled. Project work uses existing manager permission decisions; approvals
must be reviewed in Amble. Replies to project work contain a review summary.

Each platform/workspace/channel/thread/sender receives a private Amble agent.
Incoming messages expire after ten minutes. Durable receipts prevent re-execution
across concurrent delivery, restart and configuration replacement. Lost or
uncertain execution/send outcomes require review in Amble and are never retried
automatically. This deliberately favors avoiding duplicate actions over automatic
recovery. A provider can therefore acknowledge a durably admitted message whose
execution subsequently needs review. Disconnect/replacement invalidates admission
and outgoing replies before stopping the transport and the exact active turn.
`stop` or `/stop` targets only that sender's active conversation.

Private state lives under the host's `channel-agent` directory using the existing
private atomic file writer. Credentials are returned neither in status nor errors.
The SDK state adapter is durable for **one canonical daemon process**. Its locks
are process-local: do not share the directory between processes or computers.
The same bot must have one active poller/Gateway owner; Amble refuses duplicate
enabled bot identities in its local configuration. This does not detect another
installation running the bot.

Telegram uses explicit polling and `deleteWebhook:false`, preserving pending
updates. An existing webhook produces setup-required status; migrate it explicitly
with the platform operator before retrying. Discord uses direct in-process
Gateway events, with no bot-token forwarding URL. Configure Message Content and
the required Gateway intents in the bot application; connection status waits for
the SDK's actual ready event. Long replies are chunked; Discord mentions are
neutralized. SDK API operations retain the SDK's own network implementation.

Teams needs an operator-owned HTTPS ingress forwarding only
`POST /api/channel-agent/<connectionId>` to this host. Register that exact public
URL with the single-tenant bot. Preserve Authorization and activity bytes. Amble
does not provision ingress or open a public port. Microsoft RS256 JWTs are checked
against fixed Microsoft keys, issuer, bot application audience, expiry and signed
service URL before parsing. The activity must match that service URL and configured
tenant, and the SDK's native verification remains enabled. The callback router
caps bodies/responses at 64 KiB and aborts stalled callbacks after 15 seconds.
Do not replace verification with a trusted-forwarding header or use Graph reader
credentials as bot credentials.

This feature requires a host advertising `channelAgents`; older peers keep their
existing workflows. Source/fixture checks do not prove real bot registration,
public ingress, installed-runtime packaging or live-provider delivery. Those
acceptance checks require the actual operator configuration.

## Chat restart, pictures, Feishu websocket (ADR-0240 to 0243)

- `ownerUserIds` (optional) names who may send `/restart` in an approved chat; empty means the text is ordinary. Logic:
  `restart-command.ts`; the command never reaches an agent and goes through the host lifecycle intent (`requestRestart`).
- `ChannelInboundMessage.images` carries PNG/JPEG pictures fetched by an adapter from the platform's own API (Feishu and
  LINE direct chats). They are never stored; the agent manager validates them.
- Feishu `connectionMode: "websocket"` needs no public URL; `channelAgentUsesCallback` says whether a connection has a callback.

## Telegram while a turn runs

- The chat shows typing. A turn longer than 2.5 seconds gets one message with a Stop button, which the answer then
  replaces. Only General chat streams the answer into it, redacted and without the unfinished last word; project work and
  Bot conversations never do. Tool calls, commands and file contents are never shown, and approvals are unchanged
  (ADR-0201). Only the turn's author can press Stop.
- Photos, and up to three files of 8 MiB, are downloaded after access control. General chat reads text files only; project
  work saves the file for the agent. A file and its caption are not kept across a restart.
- `/new` starts a fresh conversation for that chat or topic (not in a shared group or Bot conversation); `/status` reports
  mode, agent and whether it is working. Neither reaches an agent.

## Nextcloud Talk, Synology Chat and shared budgets (ADR-0135, ADR-0196)

- `integrations/chat-platforms/nextcloud-talk.ts`: HMAC-SHA256 over the Nextcloud random header plus raw body, verified
  before parsing; outbound signed bot message. The owner names direct-message room tokens because the payload does not
  distinguish them.
- `integrations/chat-platforms/synology-chat.ts`: constant-time outgoing-webhook token; direct messages only; replies through
  the incoming webhook.
- Both are ordinary `channel-agent` transports: same allowlists, pairing, typed approvals and receipts. A group message needs
  the platform's own mention fact.
- `room-budget.ts`: 20 replies per room per 60 seconds, then a 5-minute cooldown. It applies to every platform and only adds
  a refusal; a refused message is stored as a `denied` receipt and reports `CHANNEL_ROOM_REPLY_BUDGET`.
- New platform values are gated by `CLIENT_CAPS.channelAgentWebhookChannels` in the session handler so an older client's
  strict list parse never sees them.

## Several Bots in a channel

See `../channel-rooms/README.md`.
