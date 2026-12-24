# Terminal appearance

## Optional extension extraction (2026-10-18)

The v0.1.8-test editor, preview and Ghostty parser now live in
`app/extensions/terminal-appearance`, distributed as an optional source ZIP.
The built-in Appearance page no longer mounts those controls. After explicit
installation, Settings > selected computer > Plugins > Terminal Appearance and
the Terminal Appearance Command Center action open the same editor. Native store
clients retain their existing restriction on downloaded extension execution.

This feature retains only validated device-local settings and the resolver used
by existing terminals. Saved `terminalAppearance` values keep working without the
extension; removal does not clear preferences or affect terminal sessions.
`extension/index.ts` is the public host adapter for the new client-only SDK module
`@amble/plugin/client/terminal-appearance`. It exposes scoped persistence,
validation, preview resolution and existing themed settings primitives; it has no
terminal, project, host RPC or automatic filesystem operation. The extension owns
drafts, review/apply and import parsing. Explicit file choice and searchable select
primitives now live with the shared settings components.

Current retention map, evidence and delivery limits:
[extension extraction record](../../../../../../docs/implementation/terminal-appearance-extension-20261018.md).
The earlier source candidate notes below are historical.

October 16, 2026 experiment, included in the combined `0.1.8-test` source
checkpoint. It is outside the public `0.1.7` release. Integrated parser/editor,
browser and physical terminal acceptance remain pending.
See the [implementation](../../../../../../docs/implementation/amble-fork-next-20261016.md)
and [validation record](../../../../../../docs/validation/amble-fork-next-20261016/README.md).

Appearance > advanced typography > Terminal composes this feature through
`settings/index.tsx`. The pure `index.ts` exports schema, resolver, sparse merge
and Ghostty parser functions; keeping the UI entry separate avoids a settings
persistence import cycle. `editor.ts` retains drafts, import review and save state.

Font and size rows now use searchable selectors with the same platform font list
and size bounds as Files. `typography/index.ts` owns those shared options. Follow
code font and Follow code size clear just the respective override on Save.
Custom font stacks and fractional sizes remain available through search > Use;
validation, previews, draft retention, Save/Reset and Ghostty import keep their
existing owners. See the [selector record](../../../../../../docs/implementation/terminal-font-selectors-20261017.md).

Optional device-local `terminalAppearance` overrides font family, font size,
foreground/background, cursor/selection colors and 16 ANSI colors. Omitted values
retain the existing terminal theme, code-font size and renderer font fallback.
Font sizes use the current shared 9–22 range. Colors accept strict three/six-digit
hex; family values are names rather than URLs, paths or executable CSS. Terminal
Reset clears only these overrides. Live appearance props keep the existing terminal
session, buffer, focus, selection, scroll and native/web renderer ownership.

Ghostty import requires explicit paste or selected file, then Review and Apply.
`settings/config-file.web.tsx` owns web/desktop file selection; native uses paste.
Nothing discovers or reads a home/config path automatically. Input is capped at
64 KiB. Supported keys are `font-family`, `font-size`, background/foreground,
cursor/selection colors and palette slots 0–15. Unknown keys are reported with
line/key only; their values are not echoed. Cursor style/blink, scrollback,
includes, commands and unrelated Ghostty configuration are not imported.

Apply reparses the current text, rejects invalid or changed/unreviewed input and
sparsely merges only supplied fields into the latest saved overrides. Unspecified
colors and unrelated manual drafts survive import. Save failures retain drafts.
The preview reflects user colors, so arbitrary choices can reduce contrast.

`appearance.test.ts`, `settings.browser.test.tsx` and `runtime.browser.test.ts`
exercise parser/editor/runtime behavior. Physical native terminal rendering and
installed desktop acceptance remain separate qualifications.
