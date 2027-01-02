# Amble Connector — external hosted Bots

## Status: Proposed (owner-approved for Amble 0.2.7)

### ADR-style design

**Context.** Hosted agents (Grok Bot, ChatGPT dots, Gemini, Meta Muse, Claude Duet and Claude Code
routines) run on the user's own vendor account and can only call an MCP server they can reach over
the public HTTPS internet. Amble already has Bots, task handoffs, Needs you approvals and the local
`/_internal/mcp/agents` endpoint, but no inbound connector identity, no per-hosted-agent task inbox and no way
to wake the vendors that support it.

**Decision.** Add an opt-in **Amble Connector** surface on the existing local daemon:

- New feature: `features/agent-session/bots/external-connector/`.
- The connector MCP endpoint is served locally at `/api/external-bots/connector` (Streamable HTTP
  via the same stateless MCP handler as `/_internal/mcp/agents`) and is **off by default**. No daemon listener
  is opened to the internet and the daemon's owner credentials are never accepted on this route.
- External Bots are a separate durable record (not a local hidden workspace agent): id, name,
  vendor, instructions, enabled/paused, status, encrypted wake config and queue counts. Owner
  management rides a new owner-only protocol pair `external-bots.request` / `external-bots.response`
  (permission `daemon.manage`); credentials are returned once on creation/rotation.
- Each external Bot has its own revocable static connector token (`amble_eb_…`), plus an OAuth 2.1
  authorization-server flow with PKCE S256, dynamic client registration, consent bound to one Bot
  via that Bot's one-time consent key, access/refresh tokens and token revocation. Every credential
  is revoked independently; rotating or removing a Bot revokes its OAuth grants/codes and wake
  callbacks.
- External agents can call only five tools: `check_in`, `claim_task`, `report_progress`,
  `report_result` and `ask_person`. They see only tasks/questions addressed to their own Bot. They
  cannot read chats, files, connected accounts, other Bots or owner settings, and there is no
  approval/permission tool; `ask_person` only creates a question for the owner. Questions are
  returned by `needs_you` (the owner Needs you queue) and answers are delivered to that Bot on its
  next `check_in`. Bot output is bounded, control-character-stripped, credential-redacted and marked
  `untrusted: true`; it is never interpreted as a command or approval.
- Wake support follows documented vendor surfaces only:
  - **ChatGPT dots**: MCP Events draft (`events/list`, `events/subscribe`, `events/unsubscribe`,
    `events` capability), Standard Webhooks signed callback verification and delivery of
    `task.created` / `question.answered`.
  - **Grok Bot**: per-Bot Grok routine webhook URL + bearer key, encrypted at rest, POST on queued
    work.
  - **Claude Code routines**: per-Bot `/fire` URL + per-routine bearer token, encrypted at rest,
    POST with `anthropic-version` on queued work.
  - **Gemini, Meta Muse, Claude Duet and any other vendor without a documented inbound wake**:
    scheduled check-in (the Bot calls `check_in`; owner sees next check-in/last contact). No
    scraping, browser cookies, private endpoints or undocumented wake tricks are used.
- Secrets at rest: one AES-256-GCM encrypted private state file (`store.key` + `state.enc`,
  owner-only ACL where supported). Static tokens and consent keys are stored only as salted
  SHA-256 hashes; wake tokens, OAuth pending/code/refresh material and webhook secrets live only
  inside the encrypted envelope. Callback URLs require HTTPS on port 443, resolve to public addresses
  only and are DNS-pinned with redirects/proxies disabled.

**Hosting and reachability.** Nothing is deployed by this change. The daemon remains local. A user
who wants hosted agents to reach it points their **own HTTPS tunnel or reverse proxy** at the daemon
HTTP port and configures that public HTTPS origin in Amble (`configure.publicBaseUrl`). The existing
Amble paid relay is an encrypted WebSocket daemon↔client transport today, not an HTTP ingress; using
it for this connector would require a new relay-side HTTP connector ingress/multiplexer in the relay
service (hosting/implementation outside this PR). No new hosting cost is introduced by this PR; a
future relay-hosted connector front door would need relay hosting capacity and plan gating.

**Vendor capability matrix (from official docs/report):**

| Vendor               | Add custom MCP connector                                    | Wake in this PR                                    | Login/plan                                                              |
| -------------------- | ----------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------- |
| Grok Bot             | Remote HTTPS MCP or command connector                       | Grok routine Webhook (instant)                     | Grok Bot on X Premium+/Super/Ultra or legacy Grok plans                 |
| ChatGPT dots         | Plugins → custom MCP server (OAuth/DCR/bearer)              | MCP Events (instant)                               | ChatGPT plan/workspace with custom MCP enabled (verify on real account) |
| Gemini               | Settings → Connected Apps → custom app (DCR/OAuth)          | Check-in schedule only (no documented custom wake) | Personal Google account, 18+, supported region                          |
| Meta Muse            | Ask Muse to create a custom connector / Settings connectors | Check-in schedule only                             | Meta Muse account                                                       |
| Claude Duet          | Claude connector settings (OAuth)                           | Check-in routine only                              | Claude plan; Duet cadence/limits apply                                  |
| Claude Code routines | claude.ai connector + routine                               | Routine `/fire` API trigger                        | Claude Pro/Max/Ultra/Team/Enterprise                                    |

**Not verified live here.** No paid vendor account or live hosted-agent connector was run in this
work, and no tunnel or paid relay ingress was deployed. The MCP tools, OAuth/DCR/PKCE flow, callback
verification, event delivery and wake senders are covered by in-process HTTP/MCP tests and an
injected webhook sender; vendor UI clicks and live callbacks must be verified on a real account.
Grok Build CLI is a separate local provider and is covered by the Grok ACP fix in this release, not
by this connector.

**Host header.** The daemon refuses unknown `Host` values (DNS-rebinding protection). While the
connector is on, its routes, and only those, also accept the hostname of the saved public origin, so
a tunnel or proxy does not need a `daemon.hostnames` entry or a `Host` rewrite. The proxy forwards
`/api/external-bots/*`, `/.well-known/oauth-protected-resource/api/external-bots/connector` and
`/.well-known/oauth-authorization-server/api/external-bots`. ChatGPT signs in with OAuth and the
Bot's consent key; it does not accept the static token.

**Where the tunnel points.** The dialog shows a local address while the connector is on. A host with
a TCP address shows that one. A desktop-managed host listens only on a pipe or Unix socket, so it
opens `http://127.0.0.1:6775` (another free port if taken) serving the routes above and nothing else,
and closes it when the connector is turned off. Loopback `Host` values are accepted there, for tunnels
that rewrite `Host`.

**Built-in tunnels (owner-approved for Amble 0.2.10).** The dialog offers Tailscale, Cloudflare or
the owner's own address. Source (ADR-0419): the MCP Server tunnel, `server/mcp-server/` and its
tunnel providers, from getpaseo/paseo (Apache-2.0). Nothing opens until the owner picks one and
turns the Connector on; that needs `daemon.manage` and `tunnel.manage`, from the computer itself.
A connected device can turn the Connector off but not turn a tunnel on (ADR-0033). The provider
gets its own loopback listener with the routes above only, never the daemon port, and every call
signs in as before. While a tunnel is picked its address replaces the saved one. Tailscale needs to
be installed and signed in with Funnel allowed. Cloudflare is shown greyed out for now: the host
refuses to choose or start it, and an already saved choice does not reopen.

**Owner steps.** In Settings > Providers > Add provider, choose Hosted agent. Existing connector
records and earlier assignments appear automatically. New chat offers active hosted providers
and recent hosted chats.

1. Pick a built-in tunnel, or enter the public HTTPS origin of your own proxy or tunnel, and
   enable the connector. Limit your own ingress to the connector and its OAuth routes.
2. Add the hosted provider. The settings sheet displays its connector URL and one-time
   credentials. Add the URL as a custom MCP connector in the vendor app and configure the static
   bearer token or complete OAuth with the consent key.
3. For Grok Bot, save the documented routine webhook URL and key. For Claude Code scheduled
   tasks, save the Anthropic `/fire` URL and routine token, and instruct the scheduled task to call
   `check_in` from its saved prompt. For ChatGPT dots, subscribe from the vendor app using MCP
   Events. For check-in-only setups, arrange manual or vendor-scheduled check-in.
4. Start a hosted chat, write a message and follow the task in its timeline. The provider polls or
   wakes, claims the task and reports progress or a result. Answer questions in the chat or in
   Needs you. Follow-ups can include bounded, redacted text from that conversation as reference.
5. Use the provider's switch to pause new work. Use its settings to rotate credentials or remove
   the provider and its saved work. The connector itself can also be turned off for the host.

**Tests.** `service.test.ts`, `http.test.ts`, plus protocol/session wiring tests cover off-by-default,
encrypted at rest/corrupt fail-closed, per-Bot token isolation and rotation, task/result/question
isolation, untrusted output handling, Needs you answers, Grok/Claude wakes, MCP Events verification
and signed delivery, retry behavior, OAuth PKCE/DCR/consent/refresh/replay/revocation, and real
Express MCP/OAuth HTTP routes.

**Third-party notices.** MIT licences were verified from each repository's `LICENSE` file:
uezo/dots-bridge (Copyright (c) 2026 uezo), KI7MT/agent-inbox (Copyright (c) 2026 Greg Beam) and
robinAKL/agent-room (Copyright (c) 2026 Agent Room contributors). Adapted state-machine/protocol
code carries headers naming the source and changes; full licence texts are in
`legal/licenses/dots-bridge-MIT.txt`, `legal/licenses/agent-inbox-MIT.txt` and
`legal/licenses/agent-room-MIT.txt`, and the summary is in `legal/third-party-notices.txt`. No code
was taken from Vedetta (closed source).
