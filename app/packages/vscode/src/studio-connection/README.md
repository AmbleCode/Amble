# Studio connection adapter

This module carries the complete foundation daemon protocol rather than the
conversation companion's DTOs. It does not establish full Studio acceptance.
The extension imports `index.ts`; the browser bundle imports `browser.ts` only.
Transport types come from the public `@getpaseo/client` root. Protocol hello
validation reuses `WSHelloMessageSchema` from `@getpaseo/protocol/messages`.

## Extension composition

Create `createStudioTransportBridge` only for a user-selected connection. Supply:

- `identity`: fresh `sessionId`, random `channelId`, and positive generation for
  the panel/selection epoch. These are opaque metadata, not authorization.
- `selected`: extension-private `{kind:'local',home,listen,socketPath}`,
  `{kind:'password',connectionId}`, or `{kind:'paired',connectionId,hostId}`.
- `isTrusted`: live VS Code workspace trust.
- `createTransport`: creates the selected local IPC transport, explicitly chosen
  password network transport, or existing authenticated paired transport.
- `readLocalProof`: the parent-owned exact-target credential reader. It runs only
  after connect and a validated hello. No reads occur during activation.
- `readPassword`: required for password mode; the parent owns SecretStorage and
  any legacy upgrade-header compatibility. Password hello auth stays here.
- `postMessage`: the panel's bounded delivery mechanism.

`createLocalStudioTransport` opens only the exact pipe/socket, using Node `ws`
with `createConnection`. It has no TCP fallback, redirects, owner header or
credential reader. The bridge verifies the listen target against the socket
before transport creation and proof reads.
The shared public `local-transport/index.ts` exports `assertLocalStudioTarget`;
the bridge, factory and local preview producer reuse it before networking/proof
reads. The parent legacy client calls it before `createPaseoClient`.
IPC handshake has a 15-second deadline. Binary reflection exclusion uses
zero-copy native byte search, preserving token/escaped auth exclusion without
decoding full media frames. Node-only metadata getters/observation retain
validated server info after hello and clear it on retirement.

Route only the transport channel to `bridge.receive`. Dispose the bridge when
the panel or selected connection epoch ends, before switching identity. Up to
four independently owned transport sockets allow the live client and real
HostRuntime probes to coexist. Closing a probe does not close the active client.
Webview visibility alone must not restart a host, agent or app.

`paired` is an injection seam, not a delivered paired connection producer.
Its factory must reuse an existing owner that pins the saved host key, encrypts,
performs admission and owns revocation/reconnect. Passing an ordinary WebSocket
as `paired` does not meet this contract. This module does not read or migrate
browser pairing records. The existing foundation owner is
`app/src/features/remote-routes/remote-access/client/index.ts` and `admitted-transport.ts`;
extracting a reusable Node producer belongs to that owner/parent, not this adapter.

## Foundation bootstrap hook

The parent supplies `createStudioTransportFactory({identity,postMessage,subscribe})`
once per selected epoch and caches the factory across clients/reconnects/probes.
Use the exact `studioTransportUrl(identity)` as the DaemonClient address. Configure
no `password`, `localCredential`, `authHeader`, or `e2ee`: private authentication
and paired encryption happen in the extension's admitted transport.

The actual `HostRuntimeStore` already accepts `deps: HostRuntimeControllerDeps`
and `storage: HostRuntimeStorage`. Parent composition must preserve existing
`getClientId`, `mountClientHandlers` and other defaults, replacing both
`createClient` and `connectToDaemon` through a narrow bootstrap hook before
`store.boot()`. A real probe gets its own DaemonClient and socket, and can be
adopted by the existing probe/upsert owner. Do not reuse the primary client as
a probe: HostRuntime closes ephemeral probes. Check selected generation before
applying probe results. Preserve the existing default client capabilities;
do not advertise `browserHost` without a qualified browser execution owner.
The app feature uses DI and never imports extension internals or Node modules.

## Wire version 1

Every message has `channel:'lyre.studio.transport'`, `version:1`, `sessionId`,
`channelId`, `generation`, and monotonically allocated positive `socketId`.
The distinct `lyre.studio` boot channel carries only presentation and identity.

| Direction        | Kind      | Fields / effect                                                                                                |
| ---------------- | --------- | -------------------------------------------------------------------------------------------------------------- |
| App to extension | `open`    | No URL, headers, protocols, selectors or auth fields; opens the already selected target.                       |
| Extension to app | `opened`  | Fires the transport open event asynchronously after factory return.                                            |
| App to extension | `send`    | `sequence`, `data`, `isBinary`; sends exact foundation frame after hello admission.                            |
| Extension to app | `message` | Same data fields; preserves host feature/status/error frames and binary/media bytes.                           |
| Either direction | `ack`     | Acknowledges a received frame by `sequence` and releases retained delivery budget.                             |
| App to extension | `close`   | Optional valid client close `code`; no untrusted reason reaches the socket.                                    |
| Extension to app | `error`   | Fixed bounded diagnostic `code`; never a raw exception, path, URL or proof.                                    |
| Extension to app | `closed`  | Numeric `code` and fixed reason; legacy password rejection and mandatory `E2EE_UPDATE_REQUIRED` are preserved. |

`data` is `{encoding:'text',value:string}` or `{encoding:'bytes',value:number[]}`.
JSON arrays preserve binary bytes through VS Code's JSON postMessage boundary.
The frame limit matches the foundation encrypted channel's 32 MiB limit;
pending delivery is bounded to 200 frames and 128 MiB of estimated JSON data per
socket. This accounts for number-array expansion. Unacknowledged frames time out
after 30 seconds. Wrong identities and retired socket messages are ignored;
matching malformed/replayed/out-of-order frames fail closed. Dispose removes all
transport subscriptions and ACK timers and ignores late proof completions.

First client data must be the exact unwrapped protocol hello (version 1), valid
under the existing schema, with no webview auth or unknown top-level fields.
Local proof or explicit password is added only in the extension. A pending hello
cannot accept another frame; repeated hello is denied. After admission the
adapter forwards full protocol frames unchanged and leaves role/project/filesystem
and feature authorization to the host. Binary delivery retains its binary flag.
Reflected private auth material is denied before posting to the webview.

## Required feature integration outside this module

| Workflow                                                           | Existing owner and required integration                                                                                                     | Status here                                                                                                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Files/Git, terminals/scripts, providers/plugins/schedules/settings | Full DaemonClient + foundation feature entries; retain existing host grants, errors, drafts and guards.                                     | Raw frames supported; parent full-app and installed acceptance pending.                                                                                                |
| Saved paired LAN/relay connections                                 | Foundation remote-access owner and protected enrollment store; authenticated admitted channel factory.                                      | DI only; no producer or pairing UI delivered here.                                                                                                                     |
| Rendered app preview and sharing                                   | `app-preview/browser-bridge.ts`, `hosted-rendered-bridge.ts`, remote studio and client-preview owners.                                      | VS Code origin currently falls outside the existing hosted-origin gate; needs explicit scoped rendered-preview DI and isolation/revocation qualification.              |
| Whole desktop / external gateways                                  | Whole-desktop/viewing owners and authenticated native stream engine.                                                                        | WS signaling/control frames supported; actual media, input, audio, gateway and native acceptance pending.                                                              |
| Publishing/build downloads                                         | Local/store publishing owners; `client-preview/build-download-session.ts`, transfers/downloads public entries and authorized build service. | Host commands supported by raw protocol; feature byte sessions, save/download actions, configured destinations and unknown-result recovery require parent integration. |
| File/local video media                                             | Authorized file-media owners, media worker and host session services.                                                                       | No generic HTTP fetch or unauthenticated loopback proxy; dedicated transfer and webview worker/CSP acceptance pending.                                                 |
| Accounts/provider callbacks                                        | Existing account/provider feature owners and protected return routes.                                                                       | No generic URL opener or credential bridge; explicit callback/storage integration and qualification pending.                                                           |
| Optional local CLI host                                            | Installed CLI lifecycle and daemon worker.                                                                                                  | No launch/restart/stop or host reconfiguration in this module.                                                                                                         |

Native capture/browser execution remains on the selected qualified desktop host.
An injected transport is not an Electron facade. WS unit evidence does not
qualify HTTP APIs, cookies, storage, workers, downloads, WebRTC, preview isolation,
host project denials, network pairing, previous-version compatibility or installed
webview behavior. Parent maintains the full row-by-row acceptance receipt.

## Scoped evidence

`output/vscode-studio-20261006/studio-connection` contains scoped attempts with
input hashes, durations, results and logs. The first run passed 21 bridge tests;
subsequent changes require the fresh scoped run recorded there. Protocol dist
sourcemap warnings concern missing sources and do not establish source parity.
Combined type/architecture/build and installed full-client checks remain parent-owned.
