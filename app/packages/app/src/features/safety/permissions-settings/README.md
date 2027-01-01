# Permissions Settings

The cross-computer permissions (models, tasks and file sharing) live on the computer's
**Devices** page, under Computers, with **Work on this computer**. `destination.ts` is the one
statement of that address: the `devices` route and the row's testID as the reveal anchor. Saved
`tools`, `amble-tools` and `permissions` requests for one of these rows are rewritten to it by
`normalizeLegacyReveal`. `HostPermissionsLink` opens it, and `usePermissionReveal` scrolls the row
into view and focuses it once the computer's settings have loaded. Neither saves settings or owns
authorization. `destination.test.ts` fails if the address stops resolving to a settings route.

**AI & agents > Orchestration > Remote agent here** also shows the model-sharing switch
under "Share this computer's models", using the same policy owner and save path.

Dangerous-command, locked-host, Web Access and wake switches are on the Permissions tab
(`screens/settings/host-permission-options.tsx`). This device's own OS
checks are in **This device > Permissions**. Computer > Paired Devices composes
the existing local and remote pair-device owners. App viewer invitations
and revocation on remote computers use the authenticated, negotiated
`previewAccessManagement` client RPCs through the pair-device feature. Owner
pairing retains owning-account verification on desktop, browser and phone. Updated
remote Owner hosts inject selected-host services into the original combined page,
including network controls; old hosts retain their existing surfaces with update
guidance. Local advanced grants, Teams,
QR/link/copy, revocation review and saved connection management retain their
existing owners. The computer `pair-device` link opens its own tab; its pure
`pair-device/search/index.ts` entry supplies the App access search anchor.

Individual model grants and lending limits remain in **AI & agents > Orchestration >
Remote agent here**. Agent approval modes remain with the agent; browser tools
remain under Providers > Tools & permissions. Model accounts and supported AI
consent remain under Connections. Settings search still reveals those sections.
OS permission readiness remains in This device > Permissions and is linked only
where the desktop owner supports it.

Retention and verification are recorded in
[the implementation record](../../../../../../docs/implementation/remote-owner-permissions-20261009.md).
