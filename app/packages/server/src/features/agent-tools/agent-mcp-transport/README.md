# Agent MCP over local IPC

Named-pipe and Unix-socket daemons inject the built-in `amble` MCP server as a
standard stdio subprocess. `createAgentMcpSocketConfig` selects the packaged
`agent-mcp-socket.mjs` runner and supplies only the socket path, caller ID and
derived per-agent capability through runtime environment variables.

The runner forwards MCP messages with the SDK transports to the existing
`/_internal/mcp/agents?callerAgentId=…` HTTP route over that exact socket. Its HTTP URL is
only a routing label: it opens no TCP connection, listener, OAuth flow or redirect.
The daemon retains authentication before parsing, agent existence, tool policy,
project/device authorization, request limits and browser-host affinity.

The subprocess owns its IPC requests and closes them on stdin closure or transport
failure. Diagnostics omit raw HTTP/SDK messages and capabilities. Runtime injection
is stripped from stored configuration, including an older runner path. TCP hosts
retain their HTTP configuration; disabled MCP/injection/provider policy and custom
`amble` configurations retain their existing owners. Saved internal `amble`
configuration is stripped before reinjection; unrelated custom legacy servers
remain preserved alongside the renamed gateway.

The runner speaks the initialize-based protocol. It answers a client's
`server/discover` probe (MCP 2026-07-28, sent first by `agy acp`) with "method not
found" without forwarding it, so the client falls back to `initialize`.

`agy acp` also loads session servers inside `session/new` and `session/load` (it waits at
most five seconds), before the host has registered the agent. While an Antigravity session
is opening, that agent's own capability may therefore discover its tools: `server/discover`,
`initialize` and `tools/list`, under the launch's tool policy. Tool calls are refused until
the agent is registered (`../agent-mcp-auth/opening-discovery.ts`).

Browser routing is unchanged. `browser_new_tab` selects the most recently connected
browser client; a hostname cannot be inferred from its app version. Discover and
use an owner-identified existing `browserId` for a specific physical computer.
