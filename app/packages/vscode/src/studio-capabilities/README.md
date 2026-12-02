# Scoped Studio preview adapter

`index.ts` is the extension public entry. It exports
`createStudioPreviewCapabilityBridge`, the DI contract and `StudioRenderedLease`.
The parent owns wiring in `extension.ts`, installed acceptance and the actual
private owner-session/local rendered host producer.

See the complete app-side capability contract and host dependency in
[the feature guide](../../../app/src/features/app-development/vscode-studio/capabilities/README.md).
The protocol's UI-free public entry is imported directly by this module, following
the existing VS Code/app feature composition pattern. Runtime client/protocol
owners are unchanged. The adapter never exposes arbitrary HTTP/IPC execution,
credentials, private lease/render IDs, a loopback proxy or an Electron facade.

The local-session public entry now uses authenticated IPC and the actual pure
HostedPreviewSession core. Parent source hooks and a real-session fixture pass;
installed viewing remains unqualified. Password/paired producers retain their
separate owners and cannot inherit local authority.
