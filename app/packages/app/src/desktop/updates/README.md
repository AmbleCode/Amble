# Desktop update presentation

The updater and its popup are shared: one instance in
`use-desktop-app-updater.ts`, download progress pushed from the desktop process, and the
`automatic`, `notify` and `off` update modes. `update-callout-source.tsx` feeds the same
shared sidebar callout (`SidebarCallout`), including its gift icon, changelog and install
actions, live progress bar, error retry, dismissal keys and placement above the sidebar footer.
Pacing and rollout live in the desktop package.

Amble keeps these differences: a legacy saved `automaticDownload` value adopts the new default
once; only the stable channel is requested; a build without its own release feed does not
check; and installs are silent. These are in
`packages/desktop/src/features/amble-update-policy.ts` and its call sites. The default is
`automatic`: a found update downloads in the background, installs itself once ready, and
the callout reports progress and the restart. Notify shows the ready update without
installation and waits for the person to choose **Install & restart**; Off never checks
automatically. An explicit saved mode is never overwritten. An update installed as the app
quits also relaunches the updated app, so an unattended host or headless system comes back
without anyone to reopen it.

The older `SidebarUpdateButton` files are not mounted by the sidebar; the callout is the visible
update control. They are retained rather than removed in this change.

Tests live alongside these files, including `update-callout.browser.test.tsx` for the callout
states. `packages/desktop/e2e/updates.spec.ts` checks the real app root and sidebar through the
desktop bridge fixture.
