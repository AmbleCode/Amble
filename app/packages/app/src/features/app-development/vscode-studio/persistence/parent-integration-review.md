> 2026-10-06 follow-up: the transferred presentation/root-adapter and file-owner
> drain implementation now exists. See `../composition/presentation/README.md` for
> the actual boundary and checkpoint API. Its focused checks pass; the historical
> review below describes the inspected parent composition before these fixes.
> Parent still owns root wrapping, composition/host lifecycle integration, router
> resolver and combined/installed qualification.

# Parent composition review, 2026-10-06

Read-only review of `composition/index.ts`, `composition/root-adapter.tsx`,
`root-app.tsx` and `runtime/host-runtime.ts`. Parent retains those files. Findings
apply to the observed source; later parent changes must qualify their own inputs.

## Router containment

`ExpoRoot.location` receives an internal route correctly. It does not make web
linking memory-only. Installed Expo `build/global-state/router-store.js` creates
its linking object with `metaOnly`, serverUrl and route config; it does **not**
forward `linking.enabled` from ExpoRoot. Its web `fork/useLinking.js` creates
`createMemoryHistory`, which calls actual window.history.pushState/replaceState/go
and reads window.location on popstate. An embedded root location alone cannot
qualify route/resource containment. Arbitrary `<base>` or URL mutation is not a fix.

Narrow parent-owned Metro resolver hunk, after existing canonical resolution:

```js
const resolved = resolveWithCustomWebOverlay(context, moduleName, platform);
if (
  platform === "web" &&
  customWebPlatform === "vscode" &&
  resolved.type === "sourceFile" &&
  resolved.filePath.replaceAll("\\", "/").endsWith("/expo-router/build/fork/useLinking.js")
) {
  return {
    type: "sourceFile",
    filePath: resolved.filePath.replace(/useLinking\.js$/, "useLinking.native.js"),
  };
}
return resolved;
```

This composes Expo's existing native linking hook, retaining its route parser,
dispatch, initialURL and cleanup without web history operations. The web export
still uses web UI/React Native Web; no Electron/native OS capability is implied.
Both current Expo sibling files are installed and were inspected. Inventory and
hash the actual selected native hook/dependencies as build inputs. Do not add a
second copied Expo router or mutate node_modules. Keep this override conditional
to VS Code; browser/Electron/native builds retain their current resolution.

Parent must inspect actual built import selection and qualify Link/router push,
replace, back and root recovery inside an installed webview; the proposal and
source inspection are not that acceptance. Preserve account/invitation external
return handlers and authenticate callbacks through their existing owners.

## Selected-host lifecycle and authority

Observed composition has no monotonic generation check on public configure
messages. Add a high-water generation guard before mutating `selected`, rejecting
the same/older generation and mismatched session. Parent must explicitly handle
the separate `connection:null` presentation message by retiring its selected
registry/client authority and preview adapters. Dispose the old extension bridge
on every epoch replacement; never let a delayed configure revive that epoch.

`requireSelection` currently checks connection.id alone. Capture selected identity
when creating each DaemonClient, and reject factory reconnect after selection
replacement. Cache one transport factory per epoch across independent probe
and primary clients; recreating it per configure replay resets socket IDs.

`setAppVisible(false)` flushes replicas but does not stop HostRuntime controllers,
owned listeners or reconnect/probe timers. Observed composition disposal only
sets false and drops its boot listener. Parent needs an owner-local dispose/drain
method in HostRuntimeStore that awaits controller.stop and disposes corresponding
directory/timeline/queue/replica owners. Add no host stop/restart and invoke no
credential deletion. Existing removeHost performs forgetNativeOwnerHost and push
revocation; it is **not** a harmless tab-dispose substitute.

If public metadata includes physical pipe paths/TCP endpoints, remove them from
the message contract and supply typed opaque registry display metadata through
the selected-client hook. Connection authorization and all actual endpoints
remain extension-owned. Do not let default direct TCP probes escape the injected
createClient/connectToDaemon pair. The automaticConnections:false hook is useful
but it does not itself dispose already configured controllers.

## Root remount, visibility and appearance

Observed RootApp creates composition once at module evaluation; root-adapter's
effect cleanup calls runtime.dispose -> studio.dispose. A RootErrorBoundary
generation remount then reuses that permanently disposed composition. Give the
composition a panel lifetime owner above the recovery generation; renderer effect
cleanup should unsubscribe/suspend its own presentation only. The final panel
dispose owns composition/client teardown. Root recovery must retain drafts and
be able to reconnect rather than reuse a disposed boot/store.

Wrap the same mounted app tree with existing `RetainedPanelActivity` whose active
value is the runtime's visible snapshot. This ANDs with nested panel activity,
stopping hidden viewer input/audio and owned polling while transport revocation
stays live. Current HostRuntime visibility alone does not enforce that feature
boundary. Preserve mounted state through hide/reveal; do not stop agents/previews
or remount the entire app to hide it.

Observed setTheme is a no-op. Parent appearance owner should feed VS Code's
light/dark scheme into the existing automatic-theme choice only; do not write
saved preference or replace explicit plugin/Amble themes. High contrast and settled
layout need real renderer evidence. Keep the registered appearance lifecycle
outside the router recovery generation.

## Persistence and controlled reload

The new persistence README contains exact overlay/serializer/checkpoint interfaces
and owner retention. A boolean marker or origin storage fallback is insufficient
proof of reload. Alias approved keys before existing draft/workspace/file owner
imports; retain their schema versions and authorization-first recovery. Parent
must add the actual file-owner pending-write drain before replying checkpoint
saved for all unsent source edits. No-op flush callbacks are not qualified.
