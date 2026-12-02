# Saved tool diagnosis host owner

`index.ts` exports the service, session handler, typed dependency port and native
launch observation/read ports. Dependencies inject current Owner authority, current
saved-server lookup and existing AgentManager launch facts; no runtime is constructed.

Review uses an opaque session-private HMAC config revision (credentials included,
never exposed). Probe requires explicit reviewed intent and that exact revision.
`integrations/mcp-diagnostics/index.ts` owns SDK v1.31 HTTP I/O: initialize and
explicit tools/list pages only, no redirects, SSE, processes, tool calls or OAuth.
Four pages/128 safe unique names, ten requests, 256 KiB per response/512 KiB total,
eight-second total deadline and four concurrent operations bound each service.
Partial/unsafe/truncated results never become a complete empty count.

Schemas stay in at most eight host caches of 256 KiB each; one selected schema is
bounded to 32 KiB and expires after 60 seconds. Current config/Owner checks precede
reads and outgoing delivery. Revocation/config/source retirement cancels operations
and clears caches; disposal owns all abort controllers/timers. Static header reflections
are rejected; remote raw error messages/server metadata never become diagnostics.

`launch.ts` observes existing sessions after external MCP support admission, using
weak session identity. The existing manager getter returns host-only actual launch
facts without starting/resuming a provider. Saved config, captured launch config,
SDK probe, native authentication, native lazy discovery and historical root-thread
calls are distinct. No callback authorizes a tool call or a project grant.

The session handler checks current Owner before feature parsing/lookup and again
after awaits; source-bound cancellation and final transport/legacy delivery checks
prevent delayed authority/config changes from delivering stale result/schema data.
Root integration allocates the optional protocol revision. No manifest/version edit
is included here.

## Native conversation status and explicit recovery

The optional `nativeMcpHealth` capability adds `tool.diagnostics.native.request`
and its correlated response. `native.ts` composes the existing registry review
with an already loaded AgentManager native connection; it never creates or resumes
a provider. Owner authority precedes lookup, native dispatch and outgoing delivery.
Developer/app-only callers are denied. Saved registry, actual launch configuration,
native status and authentication remain distinct evidence.

Only the selected saved server is inspected. The original selected account/provider,
session object, native query/transport, persistence home and launch configuration
must remain current. Configuration changes retire observations and recovery claims.
Recovery uses a one-use, source-bound 60-second token. The final modern and legacy
socket callbacks synchronously consume a weak reply proof, rejecting stale identities,
revocation, cloned messages and replay. Credentials, endpoint/login URLs, tools,
server error strings and configuration bodies never enter native reports.

Claude SDK 0.3.246 supplies the qualified declarations. Amble reuses the live
query's `mcpServerStatus()` and supports explicit
`reconnectMcpServer(name)` only when available and idle with no pending permission.
This is not sign-in, toggle or configuration reload. A timed-out reconnect retains
its ownership until the SDK operation settles; reads coalesce while pending. Existing
query-operation tracking prevents idle release during native control operations.

Codex status is qualified by the installed 0.159.2 generated schema: selected
`threadId` + `serverName`, `toolsAndAuthOnly`, and authoritative `runtimeStatus`.
Older/unparseable runtimes remain unavailable; missing/partial/native-unknown states
never look connected. Saved OAuth/bearer credentials do not prove authentication.
Codex exposes no recovery here: global configuration reload is not a selected-server
operation, and arbitrary server OAuth URLs have no qualified trusted sign-in owner.
No sign-in URL is opened or sent to a client.

Primary contracts: [Codex App Server](https://learn.chatgpt.com/docs/app-server),
[Claude MCP SDK](https://code.claude.com/docs/en/agent-sdk/mcp). Installed schema
qualification and focused check receipts are under `output/kilo-next-20261024/native/`.
Source/browser fixtures do not certify live-provider or installed-device behavior.
