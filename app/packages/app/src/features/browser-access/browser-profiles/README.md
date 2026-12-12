# Browser profile manager

Themed desktop-local identity management through an injected optional
`BrowserProfilesBridge`. Public UI entry: `index.ts`; `runtime/index.ts` exposes
non-UI resolve/switch helpers to resident and automation owners. `BrowserProfilesPanel` renders
one row per profile with that profile's
own actions (menu, field, cookie review and result), a single New profile button below,
and only the actions the profile allows right now (an open or default profile offers fewer,
and an open one says how to free it). It uses the existing menu, button, field and switch
primitives; `model.ts` owns drafts,
loading/errors, review selection, duplicate-submission guards and stale responses.

Lifecycle owners import `@/features/browser-access/browser-profiles/runtime/index` explicitly.
This public entry exports the error, contracts and model helpers without importing
the panel or its UI dependencies. The architecture gate requires the `/index`
specifier for a nested public entry.

Mount with a stable per-window/workspace/browser `scopeKey`; changing the scope
mounts a fresh model. Settings omits `switchTarget`; an ordinary tab supplies its
existing lifecycle callback. `switchBrowserProfile` resolves through authorized
main IPC before touching a guest and discards stale replies. A failed resolve
preserves the active guest. The callback owns atomic guest replacement, registration
and address/annotation/composer-draft retention. Private preview tabs never receive
this control.

The contract copy is desktop-local and structurally matches the desktop feature;
it does not add a remote host protocol or import another deployable application's
runtime. Missing bridge produces an explicit desktop availability state.

See the desktop feature's [production integration instructions](../../../../desktop/src/features/browser-access/browser-profiles/INTEGRATION.md)
and `legal/third-party-notices.txt`.
`model.test.ts` verifies failure/stale responses, drafts and duplicate-submit
behavior. `panel.browser.test.tsx` exercises real themed controls, cookie review,
domain selection, unavailable state and recovery at desktop/compact widths. Those
component checks do not establish Electron/installed-build acceptance. Production
adapters are implemented in the isolated integration worktree; their explicit patch
and pending checks are recorded with the desktop feature. Main shared files are
unchanged. This late candidate remains UNVALIDATED and outside the Stage2 build.

The lifecycle successor retains the modal/form through inherited hiding, but a
visibility generation cancels pending confirmation/resolve/switch work even after
the pane is revealed again. Native registration uses main-owned prepare/commit/
cancel/finish, preserving canonical old automation mapping until commit. The
resident owner publishes the saved `profileId` and guest in one synchronous turn;
`onPublish` transfers pane refs/address-draft state in that turn. A rejected cancel
retains the recovery token and both guests and tells the user to retry restoration.
These new cases are authored and still await parent-managed validation.
