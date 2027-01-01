# MCP Server

The MCP Server gives clients outside Amble, such as Claude Code, Codex, or a script, Amble's top-level tools over HTTP. It is off by default. A client sends a Bearer token the owner created, or signs in through OAuth and waits for the owner to approve it. With both turned off, every client gets the default permissions.

Code lives in `packages/server/src/server/mcp-server/` (server), `packages/app/src/mcp-server/` (Settings and setup guides), and `packages/protocol/src/mcp-server.ts` (wire schemas and access presets).

## Addresses and tunnel isolation

The MCP Server mounts its routes directly on the daemon's HTTP server: `POST /mcp` (for example `http://127.0.0.1:6767/mcp`), plus OAuth discovery and `/oauth/*` while sign-in is on. On the main daemon server, `/mcp/agents` aliases the same handler (`COMPAT(legacyExternalMcpPath)`) for older client configurations while internal agents use `/_internal/mcp/agents`. The daemon's own `daemon.listen` address decides which local and LAN interfaces accept these routes. A desktop-managed daemon listens on a named pipe or Unix socket, which MCP clients cannot use. While MCP Server is enabled on such a daemon it also serves the same routes on `http://127.0.0.1:6774/mcp` (another free port if that one is taken). That listener answers only loopback and public-URL `Host` values, returns `404` on every other path, and closes when MCP Server is turned off.

```text
daemon port (while enabled)        http://127.0.0.1:6767/mcp       daemon.listen (/mcp/agents aliases /mcp)
+ tunnel (optional)                https://abc.tunnel.example/mcp  any TunnelProvider (/mcp only)
+ custom URL (optional)            https://mcp.example.com/mcp     reverse proxy, own domain
```

All active addresses work at the same time. When MCP Server is disabled, `/mcp` and `/mcp/agents` return `404`. When enabled, non-`POST` requests return `405` with `Allow: POST`.

On the main daemon server, the routes mount after `isHostnameAllowed` (DNS-rebinding protection) and before the global CORS middleware, `mountWebUi`, and `createRequireBearerMiddleware`. This gives three guarantees:

- Requests to `/mcp` or `/mcp/agents` carrying an `Origin` header receive `403` before global CORS runs, even with auth off, so browser pages cannot call them. The sign-in pages under `/oauth/authorize` are for browsers and accept them.
- Each route enforces MCP Server authentication independently of the daemon password and local IPC.
- When disabled, `GET /mcp` and `GET /mcp/agents` return `404` instead of falling through to the web UI SPA. OAuth routes return `404` unless sign-in is on.

When both MCP Server and a tunnel provider are enabled, the daemon starts an internal loopback-only HTTP server on `127.0.0.1:0` (OS-assigned ephemeral port, hidden from config, protocol, and UI). It mounts the same routes as the daemon port, minus the `/mcp/agents` alias. `TunnelManager` exposes that ephemeral port (`id: "mcp-server"`, `slug: "amble-mcp"`), so the public tunnel gets JSON `404` on every other path, never exposing the web UI, `/ws`, `/api/*`, or `/_internal/*`. When no tunnel is active, no second HTTP listener runs.

`status.tunnel` follows the exposure: `connecting` until the provider reports a URL, then `ready`. Only a close the host asked for ends as `closed`. A provider that fails to start or drops the tunnel on its own ends as `error` with its message, logged as `Tunnel failed`, so the settings never show a stopped tunnel while one is configured. Retrying configures the same `tunnelProviderId` again.

The custom URL (`publicUrl` in config) must use `https`, or `http` for a loopback host, because tokens cross it. A saved URL that fails this check, for example one edited into `config.json` by hand, is ignored and logged. Reverse proxies forwarding to the main daemon port must also be permitted by `daemon.hostnames`.

## Authentication

`daemon.mcpServer.auth` holds two independent switches. `bearerTokens` (default `true`) accepts tokens the owner created. `oauth` (default `false`) lets clients sign in. Each switch accepts its own kind of credential.

| `bearerTokens` | `oauth` | A request gets                                                               |
| -------------- | ------- | ---------------------------------------------------------------------------- |
| on             | off     | The permissions of a valid owner-created token.                              |
| off            | on      | The permissions of a valid sign-in token. An owner-created token gets `401`. |
| on             | on      | The permissions of either kind of valid token.                               |
| off            | off     | `defaultPermissions` (`[]` by default). A presented token is ignored.        |

- **Refusals.** With either switch on, a missing, unknown, revoked, or expired token gets `401`. It never falls back to the default permissions. With sign-in on, the `WWW-Authenticate` challenge names the protected resource metadata, so MCP clients find the sign-in on their own.
- **Saved credentials.** Turning a switch off keeps its tokens. They apply again when it is turned back on.
- **Tunnel guard.** A public tunnel needs at least one switch on. Configuring `tunnelProviderId` with both off, or turning off the last one while `tunnelProviderId` is set, is refused.

New auth settings take effect after any removed tunnel exposure and ephemeral listener have closed. A tunnel can take seconds to close, and until then it serves under the old settings.

Turning both switches off, or opening a new address while they are off, hands the default permissions to anyone who can reach `/mcp`. Whoever makes that change must hold every default permission. URL settings (`tunnelProviderId`, `publicUrl`) need `tunnel.manage`, and authentication settings need `access.manage`.

## Sign-in

Sign-in is OAuth 2.1 with PKCE (`S256`) and dynamic client registration. The authorization server lives in `internal/oauth.ts`. It keeps only short-lived codes in memory, so a restart cancels sign-ins in progress but not tokens already issued.

1. The app registers at `/oauth/register`. The client ID is the app's name and redirect URIs, signed with HMAC, so the daemon stores nothing per app and anyone can register. Redirect URIs must be `https` or loopback `http`. A loopback redirect matches on any port, as RFC 8252 allows.
2. The app opens `/oauth/authorize` in the user's browser. The daemon queues an approval and redirects to a waiting page that shows a verification code (`ddd-ddd`) and refreshes every 2 seconds.
3. Every connected Amble client sees the approval in `mcp_server.access`. The owner checks that the codes match, picks the access, and approves or denies it.
4. The waiting page redirects to the app with an authorization code and `iss`. The app exchanges the code at `/oauth/token` for a token that does not expire. Amble has no refresh tokens. Revoke ends the token's access.

An approval code (`XXXXX-XXXXX`) approves one sign-in from its browser page, for an owner who approves there instead of in a Amble client. It works once, expires after 10 minutes, and carries the access chosen when it was created. At most 10 are outstanding.

Approvals expire after 3 minutes, and at most 20 wait at once. Anyone who can reach the server can fill that queue, so when it is full the authorize page offers the approval code form instead.

Approving, denying, and creating approval codes need `access.manage`. The decision grants at most the permissions of whoever makes it.

### Addresses

OAuth metadata and redirects name the address the app used, so a request must not be able to make the server claim another one. The daemon port answers only as one of its known origins: the custom URL, then the listen address and its loopback aliases, then every interface address when it listens on a wildcard. `X-Forwarded-Host` is tried first so a reverse proxy works, but only a value that is already known is accepted. Anything else gets `421`, asking the owner to add the address as a custom URL.

The tunnel listener always answers as the tunnel URL, because a tunnel can rewrite `Host` to the address it forwards to. A token issued through one address works on all of them.

### Signing key

The HMAC key that signs client IDs lives in the single row of `mcp_server_oauth_keys`. The daemon creates it on first use. Replacing the key signs every registered app out of the sign-in flow, so a damaged row is never replaced on its own. Sign-in routes answer `503` with `SigningKeyError` until the owner deletes the row. Tokens already issued keep working.

## Tokens

Owner-created tokens and sign-in tokens share one format and one table. A token reads `pmcp_<id>_<secret>`: a 16-hex-character ID and a 43-character base64url secret. The daemon returns it once, from `mcp_server.tokens.create` or `/oauth/token`, and keeps only the SHA-256 hash of the secret. Verification compares hashes with `timingSafeEqual`.

Tokens live in `$PASEO_HOME/paseo.db`, in the `mcp_server_credentials` table. `auth_kind` is `token` or `oauth`, and a sign-in token records the host its browser returned to in `redirect_host`. The table belongs to the `mcp_server` schema module (see [data model](data-model.md#daemon-database)). Settings stay in `config.json` under `daemon.mcpServer`.

- **Limit.** A daemon keeps at most 200 tokens of both kinds together. The count and insert run in one write transaction.
- **Last use.** `last_used_at` is for display. The daemon writes it at most once a minute per token, and each write sends `mcp_server.access.changed`.
- **Rows it cannot read.** A row naming a permission this daemon does not know, or with malformed JSON, grants nothing and does not appear in the list. The daemon never rewrites it.
- **Names.** SQLite text ends at a NUL byte, so a token name containing one is refused.

## Access and presets

Tokens and approval codes store explicit permissions, never preset names, so expanding a preset does not widen existing tokens. The presets are Read-only, Orchestrate, and Full (`MCP_SERVER_PERMISSION_PRESETS`). The session that creates a token, approves a sign-in, or creates an approval code must hold every permission it grants, as described in [permissions](permissions.md).

Each request builds an MCP server holding only the top-level tools its permissions allow. This catalog does not depend on `daemon.tools`. Tools meant only for Amble's own agents, such as heartbeats, voice, and browser tools, never appear. Tools routed to [connected hosts](connected-hosts.md) carry the token's permissions, not the daemon owner's.

## Where it shows up in Amble

The MCP Server is the "MCP" section of computer settings (deep link slug `mcp`; the older slug `mcp-server` is an alias). The section shows the MCP server, address, access and setup-guide blocks first. Amble's saved MCP tools (the `McpToolsSection`, "Add" and "Paste a config") follow below them. They used to sit in Tools & prompts.

- **Moved.** Saved MCP tools, their add and paste-a-config rows, and their search entries now live in the MCP section. Old links to `tools` or `amble-tools` with an `mcp-tools*` anchor open the MCP section.
- **Stayed.** Cross-computer access, Amble tools, sandbox tools and Auto Restart are not MCP. They remain in Tools & prompts.
- **Slug.** `mcp` is the canonical slug because Amble deep links already used it.

## What Amble changed from upstream

- The agent bridge route is `/_internal/mcp/agents` (upstream moved it in the same change). Persisted configs that still name `/mcp/agents` are recognised and stripped when injected entries are cleaned.
- `createAgentMcpServer` builds its server through `createPaseoMcpServer`, so bot-browser and memory filtering stay Amble's.
- Tunnel slug is `amble-mcp`, the OAuth server name is `amble`, and the token env name is `AMBLE_MCP_TOKEN`.
- Not ported: the unrelated access-v2 work from the same upstream commit, the progress notifier for long tool calls (Amble's `executeTool` has no progress hook), the upstream browser e2e spec and its helpers, and the website config schema. The `uk` locale shows English for the new strings until it is translated.
- A compact daemon test lives in `packages/server/src/server/daemon-e2e/mcp-server.e2e.test.ts` instead of the upstream full e2e.
