# Directory cache trust (app)

Decides whether a computer's saved directory cursors may be resumed after the app starts.

A host answers a saved cursor with only the changes after it. If the replica cache kept a
computer's checkpoint but lost rows it covers, resuming from it leaves those rows missing until
that host restarts. On installed 0.2.2 desktops this hid every workspace of the owner LAN
computers: their workspaces had no project rows, and the sidebar lists a workspace only under
its project.

`trustedDirectoryCheckpoint(cached)` returns the saved checkpoint only when every cached
workspace's project row is present and workspace or project cursors have at least one such row
behind them. Otherwise the directory starts without cursors, the host
sends full snapshots, and that refresh rewrites the saved directory. Nothing the person added is
removed, and no connection or permission check changes.

Paseo resumes the saved cursor as it is. This guard is Amble's own difference, kept on top of the
Paseo directory sync.

Call site: `runtime/directory-sync/index.ts` (`loadCachedDirectory`).
Tests: `index.test.ts`; browser coverage in `e2e/browser/sidebar-second-host-workspaces.spec.ts`.
