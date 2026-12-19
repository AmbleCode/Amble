# Preview test sessions

`mountPreviewTestSession` is composed by bootstrap only when the test launcher
sets `PASEO_PREVIEW_TEST_BRIDGE_SECRET_FILE`. It supplies the existing Session
implementation with an explicit Developer admission, a live fixture authority
and a dedicated Mock-only lending service. Production admission is unchanged.

The app's test-only HTTP transport uses `/__amble/test-session` on its page origin.
Metro owns the HTTP adapter and its disposal. The adapter connects to the fixed
loopback `/api/preview-test/ws` endpoint with a server-held secret. Browsers never
receive that secret. Only loopback HTTP peers with loopback or `.localhost`
Origins are accepted; tokens are bound to their exact Origin. This capability
is shared sample access for anyone already able to open that local test app,
not authentication of the person viewing it. New messages are shared test data.

`policy.ts` adds a default-deny request and outgoing-frame projection to existing
Developer authorization. `socket.ts` applies the projection to every outgoing
frame, including server information and broadcasts; binary traffic is refused.
Only the four fixed fixture projects and seven existing Mock conversations are
available. Canonical project/workspace roots, stored and live Mock configuration,
secret and plugin state are revalidated. Rotation or fixture invalidation closes
active connections. Real-provider accounts/catalogs, usage and host settings are not
returned. Files, Git execution, scripts, terminals, schedules, desktop control,
attachments and arbitrary agent creation are outside this sample session. The sample
composer may use host-local dictation: its audio goes only to this computer's speech
model, not to a provider account, and debug-recording paths stay on the host.

`catalog.ts` serves the existing provider RPC shapes from the injected built-in
Mock client catalog. It advertises `providersSnapshot`, exposes the six selectable
Mock models, and lets existing sample chats switch only to those models. The
ordinary provider snapshot owner is not called, and its broadcasts stay blocked.
Mock Slow is listed as an unavailable catalog-timeout diagnostic: its built-in
client deliberately never resolves discovery and does not support conversations.
It is not reported as a usable chat provider. No new mock provider is implemented.

Bootstrap disables bundled plugins, workspace title inference and automatic
context handoff for this test backend. Ordinary test launches preserve the
fixture home, identity, transcript and secret. Reset remains an explicit action.

Limits: 32 physical sockets, 64 logical identities retained through the ordinary
90-second reconnect grace, 8 KiB message text and 200 admitted Mock sends per day.
There is no enforced one-turn concurrency claim. The HTTP adapter additionally
bounds bodies and queued frame bytes to 128 KiB, sessions to 32, idle time to
30 seconds and polls to 10 seconds. It permits one outstanding poll per session.
The client serializes sends and never retries an uncertain send POST. Abandoned
open responses dispose their pending backend socket.

Tests: `index.test.ts` covers request/projection denial;
`transport.test.ts` covers authenticated mounting, rotation, root invalidation,
retained-identity churn and daily admission. App transport and Node HTTP adapter
tests live beside their implementations. Installed-preview acceptance and the
ordinary direct-development retention map are recorded in
`docs/implementation/mobile-test-fixtures-20261015.md` at the repository root.
