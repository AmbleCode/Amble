# Remote owner admission and LAN messages

## Owner VPN or overlay door (ADR-0323)

`owner-overlay-host.ts` owns the opt-in, the Owner's adapter choice (`owner-overlay-store.ts`), both
overlay listeners and their re-arm; `owner-overlay-door.ts` composes the reconnect listener;
`overlay-network.ts` holds eligibility and the peer rule. The rule, its fail-closed cases and the
`ready` versus `server_info` split for older clients are in
[ADR-0323](../../../../../../docs/adr/0323-owner-chosen-vpn-adapter.md). Do not send a
non-`100.64/10` overlay offer in `amble.owner.ready`: earlier clients then refuse admission.

Stability checks include sustained real encrypted bursts across three physical
connections for both Owner and Developer fixtures, followed by revoked-reopen
denial. These use isolated loopback listeners and generated credentials; they
do not qualify installed desktop media or OS input. Run
`pnpm test:remote-desktop host` from the repository root. See the
[stability guide](../../../../../../docs/remote-desktop-stability.md) for the
research-first correction workflow and full acceptance matrix.

## Owner and Developer screen access only (2026-10-12)

`allowsHostCapability` denies Viewer access regardless of a saved threshold,
including enabled `desktop.minimumRole: "viewer"`. Native computer screens
require Owner or authorized Developer access;
view-only mode does not admit a Viewer. App-only sharing keeps its existing
credential, scope, interaction and revocation owners.

The admission owner rejects legacy `amble.viewer.admit` requests with
`DESKTOP_ACCESS_DENIED` before reserving capacity or attaching a desktop session,
including credentials carrying old `desktopAccess: true` grants. The host-owned
`PreviewAccess.setDesktopAccess` service refuses true with
`PREVIEW_ACCESS_DENIED`; the verified remote owner-management channel also
rejects enabling with `DESKTOP_ACCESS_DENIED`. Explicit false remains available
through the existing management paths to remove a legacy scope while retaining
an otherwise valid app share.

Saved enum values, grant fields and old admission message schemas remain
parseable for compatibility. Settings projects a legacy Viewer threshold as
effective Developer access without persisting a read migration; host denial
does not depend on the client presentation. No protocol field is removed or
version bumped for this decision. Previous-release Owner/Developer and app-only
workflows retain their existing message shapes. Older hosts need the policy
update to enforce this restriction. See
[ADR-0031](../../../../../../docs/adr/0031-whole-desktop-connection-access.md)
for the amendment superseding the September 23 Viewer exception. Current source
and installed mixed-release validation are recorded separately in the release
test ledger; historical checks below do not qualify this changed boundary.

## Share app and Publish policy (2026-10-12)

**Checked 2026-11-25:** the optional Developer Publish grant described below is not
reachable. `allowsHostCapability` no longer reads the saved policy, and the Session adds no
permission to a Developer principal. The only Developer principals left come from
operator-signed reviewer pairing, whose permissions do not include `publish.manage`. The
text below records the 2026-10-12 design. Publish scripts are Owner-only in any case
([ADR-0324](../../../../../../docs/adr/0324-owner-created-publish-scripts-and-more-web-providers.md)).

`host-capabilities.ts` applies default-Owner `shareApp` and `publish` rules.
Session projects optional Developer action grants into `app.share` and
`publish.manage` without persisting a broader device role. Incoming requests,
project-scoped Developer policy, process/write authorization and final delivery
all retain live checks. Sharing metadata is limited to approved apps; device,
native and desktop metadata remains private. Owners retain permission editing
and revocation. See `docs/implementation/share-publish-permissions-20261012.md`
at the repository root for retention and input-specific evidence.

## Current-host cross-computer default (2026-10-10)

`resolveHostRemoteAccessPolicy` projects current-host task access on for Owner and
Developer when no policy or legacy peer preference is saved. Config loading uses the configuration-only public entry
`configuration/index.ts`; it does not load admission routes or wire messages.
Bootstrap composition uses the full feature owner. An explicit orchestration policy
always wins, including Off and its minimum role; otherwise an explicit legacy peer
choice supplies the fallback. This read projection does not persist a setting,
enable the legacy peer protocol, or select/enable model orchestration. Other
capabilities keep their existing behavior. Session authorization still enforces
remote policy, Viewer denial and approved Developer project/workspace authority.
Unrelated capability patches do not persist this default; an explicit task edit
does persist and survives reload. Source, browser and installed limitations are
recorded in `docs/implementation/cross-computer-defaults-20261010.md`.

`index.ts` owns owner/developer admission and revocation. `owner-lan-listener.ts`
composes the LAN and overlay listeners; `owner-lan-transport.ts` adapts their
pinned E2EE channel to the existing session socket. Discovery and encryption
alone do not grant session authority.

## Attachment disconnect repair (2026-09-29)

The owner listener previously applied its 1 MiB pairing frame and queue limits to
authenticated traffic too. An 800 KiB JSON message becomes larger than 1 MiB on
the encrypted/base64 wire and was disconnected before session dispatch. This
reproduces the installed host's `OWNER_CONNECTION_FAILED` receiver-error path,
displayed by the desktop client as `OWNER_CONNECTION_CLOSED`.

`owner-lan-limits.ts` retains the 1 MiB WebSocket parser and queue budget during
handshake, enrollment, management and admission. Only `amble.owner.admit`, after
credential validation, capacity reservation, session attachment and a second
principal check, invokes the optional host-only `acceptSessionMessages` callback.
The callback applies the existing E2EE 32 MiB wire ceiling and 64 MiB socket/queue
budget. The 32-frame receive queue cap remains. Developer request limits, image
validation, permissions and per-project authorization remain with their owners.
Viewer sessions and preview exchanges never promote these budgets.

The `ws` version in the lockfile has no public per-socket payload-limit setter.
The adapter confines `_receiver._maxPayload` access to one function and refuses
promotion if the socket is closed or the receiver's initial shape/limit differs.
The real-wire tests require rejection from an oversized header alone, including
fragmented messages, so changing the dependency cannot silently replace the
pre-admission parser bound with a post-allocation check.

| Existing behavior                              | Owner after repair                                  | Evidence                                                                      |
| ---------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------- |
| Saved owner/developer connection and reconnect | Existing E2EE/admission messages; no new wire field | `owner-lan-messages.test.ts`, `owner-lan.test.ts`                             |
| Supported attachment traffic                   | Admitted session transport, with bounded queues     | 2 MiB JSON and binary receipts, follow-up message, reconnect                  |
| Unpaired, enrollment and viewer restrictions   | Existing admission; initial parser limit retained   | Admission tests plus pre-handshake, pre-admission and fragmented-frame denial |
| Revocation and failed/stalled attachment       | Existing principal/capacity/session owners          | Revoked reconnect and delayed/failed admission tests                          |
| Oversized authenticated traffic                | Existing 32 MiB E2EE wire ceiling                   | Header-only rejection above the session ceiling                               |

Verification: 64 focused tests and `pnpm test:architecture` pass. The new message
regressions fail when promotion is removed. Additional receiver-compatibility
checks pass four cases and are recorded with the local diagnostic logs in
`output/owner-connection-20260929/` at the repository root.

Integrated September 29 verification repaired the missing prepared
`@opencode/client` dependency and refreshed the server declarations. The combined
remote-access, remote-models and model-lending source run passes 282 tests across
33 files; the integration record owns the final aggregate/type/browser results.
No installed host was replaced, provider was invoked, pairing was changed, or
physical two-computer attachment delivery was verified by these source tests.

The native/browser admitted client's outgoing queue now retains up to 64 MiB of
plaintext and 200 frames, including the in-flight send, instead of the former
1 MiB limit. UTF-8 accounting, before-copy binary checks and drain/close behavior
are covered by `admitted-transport.test.ts`; the encrypted frame and image
validation limits remain unchanged. See the [client guide](../../../../app/src/features/remote-routes/remote-access/client/README.md).

# Fair delivery of admitted control bursts — 2026-10-05

The owner LAN/overlay listener sets `allowSynchronousEvents: false` on `ws`.
Coalesced TCP messages yield between events so the ordered decrypt/admission
promises drain. This prevents a valid control burst from filling the adapter's
32-frame queue before its first frame is dispatched. Existing frame/byte bounds,
parser ceilings, admission and revocation remain. Real encrypted owner/developer
burst and oversize regressions live in `owner-lan-messages.test.ts`.
See [implementation and checks](../../../../../../docs/implementation/remote-desktop-improvements-20261005.md).
