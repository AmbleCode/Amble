# Native Studio save bridge

The public `index.ts` exports `createStudioDownloadBridge`,
`createVSCodeStudioSaveProducer`, `createNativeStudioSaveProducer`,
`StudioDownloadDependencies`, and `StudioNativeSave`.
The default producer uses the actual VS Code save dialog and Node filesystem
writer, not a browser anchor or an injected no-op. It supports user-chosen `file:`
URIs in the extension host; other filesystem schemes explicitly fail.

See [the browser integration and parent hunks](../../../app/src/features/app-development/vscode-studio/downloads/README.md)
for exact channel/identity, registrations, scope, bounds, integrity and lifecycle.
`bridge.ts`/`native.ts` separate the typed dialog port from real file writing so
focused tests exercise actual temporary files, atomic rename and cleanup.
No webview path, token, credential, network fetch or arbitrary execution is accepted.
Parent owns shell routing, actual trust/selected connectivity, and installed acceptance.
