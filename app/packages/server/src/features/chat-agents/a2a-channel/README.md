# A2A channel

The Agent2Agent 1.0 surface for Bots (ADR-0136). Peers call Amble; Amble does not call peers.

## Shape

- `peers.ts` — owner-created peers: name, one-time 256-bit token stored as a salted SHA-256,
  project grant or none, per-minute and per-day budgets, UTC-day usage.
- `service.ts` — Agent Card, constant-time token verification before parsing, `SendMessage`
  (`message/send`), `GetTask` (`tasks/get`), spec error codes, hop limit, task timeout and redacted
  output.
- `http.ts` — `GET /.well-known/agent-card.json`, `GET /agent.json`, `POST /`. 64 KiB, 15 s.

## Rules

- Off until the owner enables A2A, sets the public HTTPS address and adds a peer.
- The card is public and lists only enabled skills; it contains no peer names, project ids or tokens.
- No unauthenticated JSON-RPC, no shared token, no loopback exception.
- Tool-free by default. A project grant is a per-peer owner decision.
- `CancelTask`, streaming, listing, extended cards and push configuration are refused with the spec
  error rather than acknowledged.
- Peer text is fenced as untrusted; text starting with `/` creates a rejected task, never a command.
- Output passes chat redaction plus credential-shaped pattern removal.

## Limits

Tasks live in memory (500 entries, 24 hours). A restart loses them. Task continuation, streaming and
push are not built. Token rotation is remove-and-recreate.

## Tests

```
npx vitest run src/features/chat-agents/a2a-channel/peers.test.ts --bail=1
npx vitest run src/features/chat-agents/a2a-channel/service.test.ts --bail=1
```
