# Host app picker

`index.ts` exposes `HostAppPickerSheet`, the owner-facing browse for the
Remote Desktop **Add streamable app** sheet and project-tools **Browse
applications…**, and `useHostApps`. The project-tools chooser composes the hook
for suitable installed-app suggestions and the picker for direct selection,
gated by current Owner access and `projectToolDiscovery` support. Discovery and
picker selection alone neither register nor launch an application.

Updated 2026-10-15 for the project-tools picker composition. Scoped follow-up checks
pass; the [independent selection review](../../../../../../plans/project-tools/reviews/implementation-selection.md)
is Accepted with zero findings. Prior settings evidence retains its recorded scope.

The sheet lists the selected host's installed applications with their icons and
a search over name and target path. It is only reachable when the host
advertises `server_info.features.hostApps` (Windows, macOS and Linux); a host that answers
`supported: false` shows its reason instead of an empty list, and a failed pass
shows an error with Retry. Host-reported enumeration unavailability also offers
Retry. Mac/Linux rows use the existing generic icon when no icon is supplied.
Picking an app reports it to the caller. The settings sheet decides what Target
and Label become (it fills both, keeping a typed Label) and owns saving through
`set_daemon_config_request`. Project-tools instead reviews the choice before an
explicit Add to project apps or Add and open action. It can select recognized
profiles without a project-file match, or add valid absolute `.exe`/`.app` catalog
targets as application-only through host-owned project registration. The picker
does not infer arguments, save preferences or grant project access.

Nothing here reads the local machine: the catalog always comes from the selected
host over the existing session, and the picker grants no stream permission.

The catalog reloads for a changed host or connection and immediately hides the
previous catalog. Generation checks discard retired responses. The stream-app
form is keyed by host and entry, preventing a picker/form from crossing computer
boundaries. Browse remains available while configuring executable launch profiles;
manual target entry remains, including on older hosts. Picking an
app fills Target and an empty Label, preserves a typed Label and never saves or
starts a stream automatically.

`discovery-flow.browser.test.tsx` exercises the real themed form, modal, search,
picker and explicit save with Mac and Linux paths at 390 and 1280 pixels. Browser
fixtures supply host data; they do not qualify installed capture or native phone
sheet behavior. See the [implementation record](../../../../../../docs/implementation/host-app-discovery-20261002.md).

The project-tools browser suite adds direct picker/search and add-only coverage
at compact and desktop widths. Its final 29 chooser cases pass, with the unchanged
24 picker/settings cases retaining their passing receipt in the newest
[test ledger section](../../../../../../docs/releases/release-test-ledger.md).
Controlled browser fixtures and the unconnected isolated Library render do not
qualify installed application/document/video, physical-device or mixed-release
acceptance. See the
[implementation record](../../../../../../docs/implementation/project-tools-20261015.md).
