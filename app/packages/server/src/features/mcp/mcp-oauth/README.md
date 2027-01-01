# Remote MCP OAuth

Public entry: `index.ts`. Decision record: `docs/adr/0150-remote-mcp-oauth.md`.
Security review: `docs/security/mcp-oauth-review-20261125.md`.

Host-side sign-in for http/sse servers in the MCP registry. The owner starts it from
Settings > AI & agents > Tools (row menu > Sign in); the host opens the authorization page
in its own browser and receives the code on a loopback listener.

- **Authority.** `mcp.oauth.manage.request` requires `daemon.manage`, enforced in
  `operation-permissions.ts` and again in `HostSettingsSession` on every request. The server
  URL always comes from the saved registry entry, never from the request. Advertised as
  `server_info.features.mcpOauth`. The client names the server and asks before opening the
  browser.
- **Network.** `guardedFetch` only: https, no URL credentials, no localhost/private names,
  IPv6 zone identifiers and IPv4-compatible forms refused, DNS answers checked and the
  connection pinned to the checked address, 3 redirects that drop the body and caller
  headers, 256 KiB, a 10 s idle **and** total deadline per hop. Node 20+ asks the lookup for
  all addresses (`autoSelectFamily`); the callback answers with only the checked address, so
  there is no second address to try. Discovered endpoints are checked
  again; authorization metadata must name the issuer it was fetched from, and
  protected-resource metadata must name the server URL or it is ignored.
- **Private addresses.** A saved server address that is http, a local name, or on this
  computer or network fails with `MCP_OAUTH_PRIVATE_ADDRESS`. The client warns once and starts
  again with `allowPrivateAddress`. That relaxes the rules for that one origin only, including
  token refresh; redirects and metadata pointing anywhere else inward stay refused, and so do
  link-local, cloud metadata, multicast and reserved addresses.
- **Client.** Amble registers as a public client. When the server lists its token endpoint
  authentication methods without `none`, it registers for `client_secret_post`, or
  `client_secret_basic` when that is all the server lists; a missing secret fails registration
  (`MCP_OAUTH_REGISTRATION_FAILED`).
- **Tokens.** `McpOauthStore` writes `<paseoHome>/mcp-oauth/tokens.json`, mode 0600, atomic,
  malformed bytes never reset. Access tokens must match RFC 6750 `b64token`, so a server
  cannot inject header syntax. Nothing is logged, returned over the wire or put in a prompt;
  errors are codes only.
- **Use.** `bootstrap.ts` applies `withOauthHeaders` to a launch copy of the registry
  (`setHostMcpServers`). The saved registry and its summaries never contain the token. Each
  lookup carries the entry's saved URL; a record issued for another URL is refused, so editing
  or recreating an entry cannot inherit an old token. A header the owner typed
  (`Authorization`) wins. Tokens are refreshed when within a minute of expiry; a running agent
  keeps the token it launched with and a new launch or reload picks up the new one.
- **Lifecycle.** Every start, disconnect and registry edit bumps a per-name generation. A stale
  callback cannot complete after a newer start, and a token exchange that finishes after
  disconnect or entry removal is not stored. `reconcile` runs on every registry application
  (including daemon start) and deletes records or pending flows whose entry was removed, made
  local, or re-pointed.
- **Return port.** The listener binds `127.0.0.1` only. By default it takes a free port. A start
  may ask for a fixed `callbackPort` (1024–65535) so a vendor that registers an exact return
  address can be used; an out-of-range value fails with `MCP_OAUTH_PORT_INVALID` before any
  network call, and a port that stays taken after a few short retries fails with
  `MCP_OAUTH_PORT_BUSY`. It never moves to another port.
- **Kept client.** A client typed for a start is held in memory for that name, so a retry can
  pass `reuseClient` instead of the fields; a finished sign-in moves it into the token record.
  `hasClient` says whether one is held for a server URL and never returns it. Disconnect,
  reconcile and entry removal drop it. The secret is never logged or returned in a status.
- **Failure.** A failed refresh leaves the record and reads `needs-sign-in`; the server is
  launched without a token until the owner signs in again. Every failure carries a code
  (`MCP_OAUTH_*`); no server body, code or token is copied into it.

Not covered: encrypting the file with Electron `safeStorage` (ADR-0150, later hardening) and a
real authorization-server run (tests use a fake server over a real loopback callback). Windows
ignores the `0600`/`0700` mode bits; the file relies on the `%USERPROFILE%\.paseo` directory
ACL and is readable by that user account and its administrators, which is the same boundary as
the MCP registry secrets. A provider that takes its MCP config on the command line can expose
any header value in argv; that is the provider launch layer's existing boundary and applies to
typed secrets too (review L9).
