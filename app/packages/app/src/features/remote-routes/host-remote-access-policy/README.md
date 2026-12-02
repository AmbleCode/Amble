# Host remote access policy

## Owner/off default - 2026-10-26

Developer role choices are experimental and hidden by default. The Remote
desktop card renders each capability as its on/off
switch without a role selector. Enabling **Show Developer as a role** in
Settings > Add-ons > Experiments restores the Owner/Developer thresholds. Saved
Developer policies keep working while the choice is hidden and are named in the
row instead of being rewritten. New defaults save Owner. The host still owns
authorization and the one-capability patch path. See
[the implementation record](../../../../../../docs/implementation/developer-role-experiment-20261026.md).

## Separate screen control permission - 2026-10-13

The Remote desktop card composes viewing and
control rows through this public entry. `desktop` owns viewing; `desktopControl`
selects who may also send mouse, keyboard and touch input, with its own off
switch. Owner and Developer are the only choices. Control always requires viewing
access. Each edit patches only its capability. Until explicitly saved, control
inherits viewing; reading never writes defaults. Nonowners cannot edit either.
Older hosts explain the required update and keep their existing viewing controls.

Host status advertises `desktop-view` for a connection denied control; native
and web viewing remain available while Take control is disabled with an
explanation. The host independently rejects control admission and retires active
control sessions when the rule changes, while view-only sessions remain. The
new strict settings key is projected out of older-client config replies and
pushes. See [ADR-0068](../../../../../../docs/adr/0068-separate-desktop-control-permission.md)
and the [implementation record](../../../../../../docs/implementation/desktop-control-permission-20261013.md).

Desktop access is restricted to Owner and Developer (owner decision, 2026-10-12).
Viewers may use explicitly shared apps and cannot remotely view or control a
computer screen, including in view-only mode. A legacy saved
`desktop.minimumRole: "viewer"` renders effective Developer access without a
config write on read. Explicit desktop edits use the supported Owner/Developer
roles. Legacy schema values and desktop grant fields remain parseable for older
peers, while host admission denies Viewer use. See
[ADR-0031](../../../../../../docs/adr/0031-whole-desktop-connection-access.md).

Share app and Publish add independent, default-Owner rows when `appActionPolicy`
is advertised. Owners (including verified same-account connections) may opt into
Developer or disable remote access. Only owners edit these policies. Developer
sharing creates app-only invitations for approved projects; it cannot grant
desktop streams, invite developers, revoke other devices or edit permissions.
Developer publishing is restricted to approved workspace roots. Host-wide tool
installation and CLI login remain owner actions. The local owner retains recovery.
The host advertises live action availability after edits; the renderer retires
open sheets on withdrawal. Config reads and pushes include the new keys only
after client negotiation, preserving older clients' strict parsing.

`index.ts` exposes the shared owner-only settings component. Amble tools mounts
models, cross-computer tasks and cross-computer file sharing together. Native
desktop, desktop control, Share app and Publish stay on by default, so Computer

> Permissions no longer offers their rows. Their former feature
> pages link to Permissions; model grants remain beside their feature. Each is a
> host-scoped edit of `features.remoteAccess` through the existing daemon config patch RPC. The host
> enforces authorization; the component checks `daemon.manage` and the
> `hostRemoteAccessPolicy` feature marker before offering edits.

`variant="models-sharing"` presents the models screen's own card: the models screen
already names the section, so the same models row renders as a card under
"Share this computer's models" without its own "Remote access" heading. Its
switch sits beside its label. While sharing is on, "Who can use them" offers
Owner and Developer as two visibly selected choices with their meaning beside
each choice. The redundant `On · <role> or higher` line is dropped in every variant
because the switch and the control already say it. An inherited rule is still
spelled out when no control states it. Only known nonowners see the owner-only
explanation beside the disabled controls. The rows, the `daemon.manage` and
feature checks, the one-capability patch and the test ids are identical in both
variants.
When a host advertises `modelLending`, the adjacent remote-models feature adds
the Developer model grant, per-person limits, activity, Stop, and history. The
policy still decides whether Developer source discovery and inference are on;
the grant narrows which models they can see or use. Owner source use stays
unrestricted. Saving that grant does not edit `features.remoteAccess`, and a
Developer never receives owner lending controls.

`variant="remote-desktop"` places the desktop switch, role threshold and
selected rule inside the Remote desktop task card. It keeps the same host
checks, patch and test IDs. This variant does not mount per-device Viewer
desktop grant controls.
The Who can connect label precedes Owner and Developer on one row when
space permits, wrapping the intact role control on narrow screens. The selected
rule remains below it; orchestration retains its stacked label and choices.

`variant="orchestration"` uses the same compact switch and bounded role control
for Cross-computer tasks. It describes remote agents handing off approved-project
work; the gate affects `agent.orchestrate.request` / `cross_host_agent`, while
direct human connections keep their existing access. It keeps the legacy
saved peer-preference fallback when the setting is absent and shows the owner-only note
beside disabled controls.

An absent setting displays the host default without writing it: desktop
owner/developer, model owner, and current-host orchestration on for Owner/Developer.
An explicit saved orchestration policy wins, including Off and its role threshold.
When that policy is absent, an explicit legacy peer preference is retained, including
Off; this does not enable the separate legacy reciprocal-approval protocol. Current
hosts project the effective orchestration policy from their config owner. Older hosts
retain their existing capability/reciprocal-approval path. Model-orchestration
enablement and provider/model selections remain independent.
Each edit patches one capability only, so settings for the others remain intact.
Offline and older hosts keep an explanatory state. Neither a legacy Viewer
desktop threshold nor a saved per-device desktop scope authorizes Viewer access
to computer screens.

Retention: native desktop status remains in
`whole-desktop/settings.tsx`; saved RDP/VNC app connections remain in
`screens/settings/remote-desktop-section.tsx`; remote model selection, saved
offline choices, and provider setup remain in `remote-models` and Providers;
older peer connections, audit, and approvals remain in `peer-coordination`.
The cross-host task sheet accepts policy-capable connected hosts without a
reciprocal peer record while retaining that record check for older hosts.

The existing host-owned management paths retain explicit removal of legacy
Viewer desktop scopes. Enabling such a scope is denied at the host. App sharing,
device revocation and Owner/Developer access keep their existing owners.
