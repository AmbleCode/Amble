# Bundled VS Code Studio adapter

Current composition (2026-10-06): the integration below is implemented in `root-app.tsx`, the VS Code-only Metro overlays, `composition/index.ts`, `composition/presentation/index.tsx`, native Connect and the extension Studio shell. The host-route public boundary waits for authenticated registration; the shell freezes retiring renderer routes after checkpoint success. Composer and real file-owner drains are connected, as are scoped native download/account/preview ports. Candidate11 has actual installed Windows navigation, IPC workspaces, terminal, file save/reload, unsaved-conflict and native-download acceptance. Full live preview/desktop/account/publishing, peer/platform and release qualification remain open. See [current retention and exact evidence](../../../../../../docs/implementation/vscode-studio-20261006.md). The older integration instructions below describe the retained interfaces, not an unfinished replacement UI.

This feature adapts the full foundation plain-web application. It provides no
replacement UI and does not claim installed full-client parity. Import `index.ts`
for pure contracts, runtime and UI storage. The extension adapter public entry is
`app/packages/vscode/src/studio/index.ts`. No Electron bridge is installed.

## Exact producer contract

Parent produces a fresh private plain-web export and copies its entire resources
to `app/packages/vscode/dist/studio`; frozen candidates are never inputs to mutate.
Parent owns export, staging, source/artifact inventory, hashes and archive audit.
This adapter does not run another exporter.

`dist/studio/manifest.json` has this exact shape:

```json
{
  "version": 1,
  "bootstrap": "studio-bootstrap.js",
  "scripts": ["_expo/static/js/web/entry-HASH.js"],
  "styles": ["_expo/static/css/global-HASH.css"]
}
```

Scripts/styles use the export's actual names and execution order, including lazy
chunks, fonts, images, worker files and feature resources in the hash allowlist.
No source maps, credentials or host profile are packaged. Inline executable
export scripts must become inventoried external resources, not CSP exceptions.
Parent bundles `vscode/src/studio/browser-entry.ts` as `studio-bootstrap.js`.

`createStudioHtml({manifest,resourceUri,cspSource,nonce,sessionId,connectOrigins,exportHtml})`
renders the local application root and bootstrap. `resourceUri(path)` is parent
`webview.asWebviewUri(Uri.joinPath(studioRoot,path)).toString()`.
Set `localResourceRoots: [studioRoot]`, scripts enabled, and
`retainContextWhenHidden: true`. Use fresh base64url nonce/sessionId per panel.
`connectOrigins` contains reviewed HTTPS public account/service origins only.
The separate host transport bridge does not need loopback HTTP or TCP CSP access.
Pass inventoried export `index.html` as `exportHtml`: the adapter retains its
generated Amble font faces and Expo reset styles, rewrites their known asset
references and excludes executable HTML.

Producer calls `rewriteStudioJavaScriptAssetRoots(source)` on emitted JS and
`rewriteStudioCssAssetRoots(source, relativeCssPath)` on emitted CSS; inventory
every rewritten byte. JS known absolute asset literals become expressions using
the immutable `globalThis.__AMBLE_STUDIO_RESOURCE_ROOT__` set by bootstrap before
Expo imports. CSS uses packaged relative paths from its own directory. Retain
actual generated assets; qualify rewritten emitted chunks, workers and fonts.
Do not rewrite arbitrary project app URLs, cookies, host endpoints or protocol
payloads. CSS URLs, JS lazy chunk public paths and worker URLs require their own
inventory; rewriting index.html alone cannot establish these. The adapter loads
manifest scripts through actual `asWebviewUri` addresses, sequentially after
initialization, rather than navigating to the generated index.html.

## Parent integration hunks (existing owners only)

1. `extension.ts`: register `amble.openStudio` editor-panel command beside the
   existing sidebar. Create HTML through the adapter above, then create
   `createStudioController(ports,{route,visible,theme})`. Forward each message to
   `controller.receive(message)` OR the admitted transport bridge's `receive`.
   Bind panel visibility/theme to controller methods. On disposal release listener,
   controller and the exact bridge; no agent/preview stop or daemon restart command.
   Persist last safe route in a versioned extension-owned UI record. Keep workspace
   trust enforcement ahead of transport actions.
   `requestConnection` is a controller port for the native chooser.
   `controller.setConnection(identity|null)` sends only opaque connection identity;
   never send selected endpoints, passwords, proofs or encryption metadata.
2. Parent plain-web startup before `index.ts` app imports: consume boot with
   `takeStudioBoot(window)`. Supply it explicitly to root/startup composition.
   Run the ordinary guarded foundation startup only after initialization. Do not
   replace `RootApp`, feature routes or owners with shortcut controls.
   `createStudioAppAdapter(boot,ports)` supplies the actual composition adapter:
   `runtime`, `getConnection()`, `requestConnection()`, `dispose()`.
   Connect the existing Library Connect owner to `requestConnection()`; it posts
   the current-session `connect` presentation message to the native chooser.
   `ports.connectionChanged` is the typed parent callback for selected HostRuntime
   installation/removal. `getConnection()` returns only identity, opaque URL and
   the cached admitted transport factory. No selection means no transport/start.
3. `root-app.tsx`: supply ExpoRoot `location` with the initialized internal route
   (e.g. `/open-project`), not the VS Code resource URL. Feed mounted router.replace
   into `createStudioRuntime.navigate`; record `usePathname` through
   `runtime.recordRoute`. Parent must choose memory/embedded linking: ordinary
   browser history must not navigate away from the webview document. Existing
   root-recovery generation still enters `/open-project`.
4. `HostRuntimeStore` already accepts `deps: HostRuntimeControllerDeps` and
   `storage: HostRuntimeStorage`. Inject createClient AND connectToDaemon using the
   connection worker's browser-only `createStudioTransportFactory` and exact
   `studioTransportUrl(identity)`. No `localCredential`, `password`, `authHeader`
   or `e2ee` in app config; extension-side admitted transport owns these. Browser
   bundling must import `studio-connection/browser.ts`, never its Node index.
   The actual bootstrap already imports that browser entry and injects the
   browser factory through `StudioBoot.createTransport`. Cache one factory per
   identity; independent probes/client sockets keep monotonic socket IDs. Tab
   close or selection replacement closes owned client transports; parent disposes
   its exact bridge on selection replacement, never on individual probe close.
   Saved host metadata/private connection persistence belongs to the connection
   owner and must not use this UI storage adapter.
5. Parent runtime/bootstrap: use `manageDaemon:false`; compose visibility through
   HostRuntime.setAppVisible AND the retained-panel active context at the app root.
   Keep revocation transport live while hidden. Parent foundation appearance owner
   uses VS Code color scheme only for automatic preference, preserving explicit
   Amble/plugin themes. UI adapter never writes the saved theme preference.
6. Parent storage composition: alias/inject AsyncStorage through
   `createStudioStorage(boot.api, reviewedKeys)` for explicitly reviewed UI keys.
   Existing example keys: `@amble:app-settings`, `workspace-layout-state`,
   `amble:last-workspace-route-selection`, `@amble:create-agent-preferences`.
   Preserve existing schemas. Registry/identity/pairing/account keys are rejected;
   their current owners require separate private persistence. Composer draft and
   file edit persistence need actual owning state integration, not new fake drafts.

## Remaining parent-owned acceptance

Existing Library/workspace/files/Git/terminal/script/agent/preview/sharing/publish/
desktop/provider/plugin/schedule/settings routes remain the reachable owners in
the bundled app. Browser-native capability limits stay truthful. HTTP downloads,
media workers, Blob export/download, authentication return links, saved pairing,
file picking and browser origin restrictions require actual scoped adapters and
installed evidence. CSP or successful static loading alone does not qualify them.
No hosted-app iframe, unauthenticated proxy or fake Electron capability is supplied.

Full-client inventory in `docs/architecture/vscode-studio.md` remains unqualified
until parent verifies the combined bundle and exact installed artifact, denial,
reconnection/revocation, previous/current hosts and real end-to-end workflows.
