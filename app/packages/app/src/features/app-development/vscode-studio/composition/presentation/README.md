# Studio presentation and reload checkpoint

Parent root composition imports `StudioPresentationBoundary` from the public
`features/app-development/vscode-studio/composition/root-adapter` entry. Put it inside the existing
`StudioCompositionContext.Provider`, above `RootErrorBoundary`/renderer generation
and above the existing `AppearanceProvider`:

```tsx
<StudioCompositionContext.Provider value={studio}>
  <StudioPresentationBoundary>
    <RootErrorBoundary>{/* Existing renderer tree and AppearanceProvider */}</RootErrorBoundary>
  </StudioPresentationBoundary>
</StudioCompositionContext.Provider>
```

Keep `StudioRootAdapter` inside the router. Its cleanup detaches navigation only;
it does not dispose the composition. The boundary owns one cached panel lifetime
per composition, not per renderer generation. A validated host `amble.studio`
`dispose` message disposes presentation/checkpoint listeners and calls the existing
composition disposal. Renderer recovery, visibility changes and nested hidden
panels preserve the same lifetime. Ordinary non-Studio trees pass through unchanged.
The parent final panel teardown must deliver that dispose message before dropping
the boot subscriber (or explicitly call the lifetime runtime's disposal).

The boundary composes existing `RetainedPanelActivity`; nested inactive panels
remain inactive. The existing appearance owner receives its color-scheme context.
Only automatic theme selection follows the VS Code scheme; explicit built-in,
plugin and eligible backer preferences retain their existing owners. High-contrast
variants currently map to the corresponding foundation light/dark scheme; this
adapter does not claim a new qualified high-contrast palette.

The checkpoint is mounted once for the panel. It calls the existing public
`flushDraftStorePersistence` and new public
`file-pane/editor.flushFileDraftPersistence`. The latter drains actual mounted
hydration and queued writes, including a closed pane's latest edit, and loops when
new edits/owners arrive during draining. Successful closed owners retire; failed
owners retain their draft and fail the checkpoint. A later checkpoint retries a
write failure. Failed hydration cannot safely overwrite unknown stored work and
continues to deny acknowledgement. The bridge carries only session/request/status,
never draft/source content. Final disposal suppresses a late acknowledgement.

The extension must await its real checkpoint before controlled reload and leave
the current tab intact on failure or timeout. No-op storage flush, `pagehide` or
this adapter alone proves abrupt process-termination durability. Attachments and
workbook retention retain their existing owner limitations.

Scoped evidence: `output/vscode-studio-20261006/studio-presentation`.
Parent retains combined architecture/types, actual bundled navigation/theme and
installed reload/serializer acceptance. No Metro/package/browser runner was used.
