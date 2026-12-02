# VS Code Studio persistence integration

The browser-only entry `browser.ts` reexports the real foundation-owner AsyncStorage
adapter. `index.ts` exports trust-aware restored-tab validation and the controlled
reload checkpoint controller. Neither entry reads credentials, host state or files.

Compose storage and checkpoint owners as described in
`app/packages/app/src/features/app-development/vscode-studio/persistence/README.md`. Snapshots use
VS Code `getState/setState`; public checkpoint messages contain only the panel
session, monotonic request ID and status. Parent owns exact panel serializer,
workspace trust, native reload actions and the required real file-owner drain.

Pending integration: registered serializer, overlay, installed reload/restart,
attachment blobs and abrupt-termination behavior. Existing source/unit receipts
do not imply full-client parity or frozen-artifact acceptance.
