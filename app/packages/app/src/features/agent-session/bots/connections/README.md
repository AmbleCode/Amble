# Song connections

Public entry: `index.ts`, `BotsConnectionsPanel({data,chat,dot,ports,onClose,active?})`.
Root mounts this in the existing Song settings/modal owner and supplies the
authenticated selected-computer transport. No runtime, provider, host manager or
credential service is constructed by the panel.

Keep this panel mounted across sheet dismissal. `active` defaults to true and is
combined with inherited `useRetainedPanelActive()`; either can pause it. A visited
computer/workspace/agent/Dot keeps its own mounted model, server choice, reviewed
action, schema disclosure and exact pending action ID/digest across picker,
disconnect and temporary missing-selection changes. No first-conversation fallback
silently changes targets. Unselected targets stay hidden and inactive. An offline
selected target retains its review with actions disabled and reconnect guidance.
`supports(serverId)` must reflect current online/capability status, with the parent
rerendering on connection changes. The port remains a current check even before
that render. Retention ends when the owning Song surface actually unmounts; host
receipts remain durable through the host service.

The panel preserves the connection/tool Enabled and independent Ask first
decisions (MIT, Atai Barkai; retained notices in `../upstream`). It adapts
those controls to Amble's registered-server authority and canonical conversations.
Endpoints, header values and local commands are never accepted here. Manage
registered tools opens the existing Tools owner through a narrow injected port.

The plain TypeScript model owns requests, generation fences, exact decision
recovery and disposal. Its three-second polling and new loads/actions stop while
hidden, inactive, unselected or offline. A keyed retained instance fixes identity;
activity changes do not reconstruct it. In-flight responses from an earlier
activity generation cannot overwrite retained state. Reopening refreshes status,
not mutations, and reads an exact pending action before optional stale catalog
reads. A lost approval response retains the same action ID/digest; recovery
checks the stored action before retrying that exact decision. Unknown is terminal
and never replayed. Continue conversation calls an unsent-composer port, not Send.
Confirmations from an earlier visibility generation cannot start an action even
if the target is shown again. Root's external Continue port must also recheck
activity/scope after its own awaited review before staging an unsent draft.

The host snapshot is authoritative for global/specialist ceilings and all tool
switches. A saved preference does not prove enrollment or enforcement. The panel
reports unavailable provider/native sessions explicitly; unsupported Codex native
MCP suppression must not be represented as an enabled managed connection. Existing
ordinary Song chat/page/knowledge/voice flows retain their owners.

`list_history` exposes metadata only, including after page grants are revoked.
Reviewed terminal-record retirement frees bounded host capacity while retired
action IDs stay blocked. Removing active grants never deletes the immutable
managed-launch reservation. Root owns initial enrollment and strict provider
adapter enforcement; arbitrary provider shell/network access is a separate scope.

`Review revoked connection grants` is independently reachable when a fresh
canonical snapshot is denied. It uses new owner-only `recover_binding` metadata,
then an explicit destructive confirmation sends `cleanup_binding` with both
reviewed revisions and the exact target. The host rejects regrant/replacement or
stale revisions and retains managed-launch protection. No cleanup is automatic;
it never invokes a provider/tool. Existing action history shapes are unchanged,
and the model refuses a recovery response for another target or request kind.
Review also explicitly restores saved settings from a matching interrupted
cleanup journal before returning metadata. The panel discloses this effect.
Restoration keeps a newer binding revision and does not grant new page access,
reset native-launch enforcement or replay an action. An uncertain restoration
remains an error; the host retains its journal or the already-restored settings
for another explicit review, including after host-service recreation.

Source tests are authored, unrun under the shared-machine HOLD. Root owns protocol
message negotiation/authorization, integrated composition and ledger admission.

October 19 presentation refactor: `panel.tsx` retains conversation selection and
the exact-target mounted boundary. `panel-state.ts` keeps presentation state,
current activity/ports references and confirmation-generation checks around the
existing `useSongConnectionsModel`; it adds no request or polling owner.
`panel-sections.tsx` renders policy, recovery, server/tool, action and history
controls with memoized callbacks that include their reviewed revision inputs.
Schema disclosure and notices remain above the individual sections so replacing
an action or hiding a retained target does not move their ownership.

The eight browser cases retain their assertions. The retention case additionally
replaces transport/support callbacks for the same mounted target, checks exact
unknown-action recovery through the new transport, then disables the new support
callback without issuing another request. Browser fixture ports are allocated
once per fixture and keep live online/activity closures; theme setup stays in
its existing fixture owner.

Scoped lint and formatting pass for these four presentation files; receipts are
under `output/song-connections-20261019/style`. Model/unit, browser, app/desktop
types and architecture verification remain pending admission for these inputs.

## Apps live in the computer's Connections page (2026-11-26)

This panel no longer renders an app catalogue or the Stage 7 presets. The Owner-only connector
catalogue in `app/features/connections/connectors` is the one app list, shown on **Settings → computer →
Connections**. It owns connect/test/refresh/disconnect/remove and shows real vendor
requirements.

Here, `ports.manageTools` opens that page (the `integrations` host section). The
per-conversation tool switches, standing answers and history below are unchanged.
`catalog*.ts`, `presets*.ts` and `preset-registry.ts` remain as tested data modules but are not
composed by the panel; their previous records are
`docs/implementation/bots-connections-catalog-20261116.md` and
`docs/implementation/stage7-presets-20261122.md`.
