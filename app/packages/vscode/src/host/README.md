# Companion host adapter

`createHostService` is the public entry. It imports only the supported
`@getpaseo/client` root and receives an optional typed client factory. The
extension owns workspace trust, user connection choice, SDK transport injection,
SecretStorage and membership validation before writes. The host retains actual
authorization, provider permissions and orchestration.

Explicit remote connections require a `/ws` WebSocket URL and password. Local
connections require `url: "ws://localhost/ws"` and a parent-resolved
`local: { home, listen, socketPath }`, without a password. The service never
reads credentials. The injected factory receives `(config, input)` and must
bind IPC to the exact socket/pipe, use the existing owner credential reader,
and fail closed if that proof disappears. It must never fall back to TCP or
replace global WebSocket. The public SDK's optional `webSocketFactory` and
`localCredential` are owned by the parent SDK change.

DTOs project names, stable identifiers, statuses, supported permission action
IDs/labels and authorized conversation text. Raw SDK errors, connection inputs,
provider metadata, permission inputs, tool payloads and absolute workspace paths
are excluded. Configured remote passwords are redacted from human text; opaque
IDs stay exact. Arbitrary authorized source discussions are not regex-filtered.

Permission responses refresh the pending request and resolve an exact advertised
action ID. Requests without actions remain visible and must be answered in Amble;
no generic approval is fabricated. Creation requires a real explicit model
because the current SDK creation format is `provider/model`; model catalogs come
from `providers.listModels` and omit explicitly unselectable entries.

`updateAgentSetting` uses the public handle's model/mode/thinking operations for
the currently selected active agent. Refresh before dispatch, recheck selection
and workspace trust after awaited reads, and project only a host-confirmed
post-write snapshot. Modes come from the agent's advertised dynamic modes;
thinking choices come from the current model catalog and require the host's
`agentThinkingUpdate` feature. Unsupported hosts stay update-required. A failed
confirmation does not claim the write was rejected or retry it automatically.
Provider notices use a fixed recovery message rather than raw provider text.

`modelUpdateSupported` denotes availability of the existing host operation, not
a guarantee that a provider can switch to every model. The snapshot capability
contract has no model-switch flag. `AgentConfigSession` and
`AgentManager.setAgentModel` accept explicit model IDs without a catalog allowlist;
provider sessions validate them. Preserve that behavior, including custom IDs and
provider rejection. No successful value is projected before the confirming refresh.

Connection and selection generations isolate late async work. The service owns
timeline/agent listener disposal and an unreferenced one-second connection-state
watcher. Requests and `getState` also detect loss immediately. Reconnect creates
a fresh SDK client; callers must select work again. Timeline events refresh the
canonical projected history, coalesce concurrent refreshes, preserve loaded
older pages, reject older async epochs and clear rows on replacement. Live
subscription denial clears selection. Disconnect leaves reconnect input in
memory; disposal clears it and observers.

App preview should use Amble's existing authorized workspace App Preview entry.
The public SDK root does not expose the workspace browser lease/viewer workflow.
The public `@getpaseo/client/native-preview` subpath expects a caller-supplied
authorized transport and is not a replacement for lease admission. Do not open
arbitrary service URLs, infer app authority from ports, or expose preview tokens
to the webview. Preview remains outside this adapter.

Scoped tests: `npm run test:unit -- src/host/tests/service.test.ts` from this
standalone package. Tests use injectable fakes only; no running host or provider
is contacted. Check attempts and exact input hashes are recorded in the root
release test ledger. Packaging and installed extension acceptance remain with
the parent.
