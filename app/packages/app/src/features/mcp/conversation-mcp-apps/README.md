# Conversation MCP Apps

Public entry: `index.ts`. `ConversationMcpToolRow` composes retained text/tool controls
with an explicit **Open interactive tool UI** action. `agent-stream/view.tsx` supplies
the real native tool data and current host/agent/workspace/root/activity identities.
It skips ordinary, running and read-only rows. Explicit activity survives isolated
compact tool-group modal context; retained-panel and panel visibility also fence reads.

Completed native MCP calls remain text-only until current registry discovery finds
one exact HTTP server and one matching UI declaration. Discovery is shared by
mounted rows on the same client/server, released when the last row leaves, and
invalidated with the existing registry/diagnostic events. Missing, ambiguous,
mismatched or failed discovery adds no button, loading message or UI error.
Unsupported connection/device/alias guidance requires explicit result UI metadata.
Declaration-only UIs remain available on supported connections. Discovery reads no
HTML and performs no native-launch review; an explicit open repeats current
declaration discovery and retains all launch/resource verification below.

The first supported source is Codex's native `mcpToolCall` item. The server mapper
adds separate native server/tool/call identity in existing timeline metadata. Display
name parsing, assistant HTML and generic tool envelopes never establish this source.
The existing timeline hydration retains original text/details and structured results.

Only literal provider identity `codex` is qualified across the agent, timeline and
launch review. The existing provider-session-mapping owner rewrites runtime and
stream identity to the selected account/custom provider ID; the launch getter
returns that same selected agent.provider. Opaque aliases with native Codex result
origin and an advertised UI receive explicit unsupported guidance with no host query. Account
names, icons and substrings are never used to infer canonical identity. Alias
qualification remains a later extension through the existing identity owner.

Every explicit open waits for an owned invalidation subscription, reads the current
saved registry, requires one exact HTTP server and one matching tool declaration,
then uses the existing authenticated MCP service to read that exact resource. Result
UI metadata, if present, must match the declared URI. Returned server/tool/URI/MIME
and host provenance are checked again before mounting. A missing/ambiguous identity,
unsupported transport, denied scope or failure preserves readable text recovery.

Before and after resource retrieval, the existing `reviewToolConnection` SDK port
uses #7's `AgentManager.getToolConnectionLaunch` capture to require the selected
agent's active known launch to match the saved private configuration. Both reviews
must retain the same opaque configuration revision. An idle session is allowed;
closed/history-only, missing/unknown capture, changed credentials and per-agent
overrides are refused. No capture observer is added and an SDK match is never
native authentication evidence. Current agent/workspace/root/runtime identity and
both MCP/diagnostics invalidation subscriptions fence the UI lifecycle.

The host retains its current Owner-only ingress/network/egress checks. UI eligibility
also requires management permission, `mcpAppsReadOnly` and the existing Owner-only
advertisement used by normal bootstrap; this does not start account transfer or
require a cloud account. Developer and App-only data never gains host authority.
Older/custom hosts without these advertisements retain text.

The public MCP sandbox remains the trusted opaque outer/inner implementation.
Only a bounded 32 KiB text/structured result is supplied, excluding `_meta`, image
and resource blocks. After the UI initialize/initialized handshake, one mediated
`ui/notifications/tool-result` notification delivers it. This grants no tool/resource/
link/permission capabilities. `tools/call` remains denied. Existing CSP, outer
frame navigation blocking, source-window binding and message limits remain.

Hide, close, unmount, host/client/agent/workspace/root/result changes, disconnect,
Owner capability/permission loss and registry/configuration invalidation cancel or
fence pending work and remove the frame. The feature owns observer release and
cancellation. It never modifies composer drafts, starts providers or sends messages.
Local app state resets on reopening; native phone uses text fallback.

Provider server identity is matched against the **current** saved declaration;
the active captured launch must match it. This does not attest a historical call's
authentication or its original runtime after that runtime has been closed/replaced.
It is a read-only qualification, not full MCP AppBridge or every-provider parity.

Tests hydrate the native mapper's real SDK result into the retained timeline, mount
the shipped row/text-details owner, read through the actual daemon/client/SDK and
interact in real Chromium. Routing/session bindings are controlled fixtures rather
than a full installed app or live provider. See the implementation record for input
hashes, captures, old navigation gate reuse and acceptance limits.
