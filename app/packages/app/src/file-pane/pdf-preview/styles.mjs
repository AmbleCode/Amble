// A self-contained renderer cannot consume React Native styles. Pass the app's
// semantic tokens and shared control geometry across the document boundary.
export function pdfStyles(theme) {
  return `
* { box-sizing: border-box; }
html, body { height: 100%; margin: 0; }
body { display: flex; flex-direction: column; background: ${theme.background}; color: ${theme.foreground}; font: ${theme.fontSize}px ${theme.fontFamily}, system-ui, sans-serif; }
.toolbar { display: flex; flex-wrap: wrap; flex: none; align-items: center; justify-content: center; gap: ${theme.spacing}px; padding: ${theme.spacing}px; border-bottom: 1px solid ${theme.border}; }
.group { display: flex; align-items: center; padding: ${theme.inset}px; border: 1px solid ${theme.border}; border-radius: ${theme.groupRadius}px; background: ${theme.surface}; }
button, input { font: inherit; color: inherit; border-radius: ${theme.radius}px; }
button { display: inline-flex; align-items: center; justify-content: center; gap: ${theme.spacing}px; height: var(--control-size); min-width: var(--control-size); padding: 0 ${theme.spacing}px; border: 0; background: transparent; cursor: pointer; }
.toolbar { --control-size: ${theme.controlSize}px; }
button svg { width: ${theme.iconSize}px; height: ${theme.iconSize}px; flex: none; }
button:not(:disabled):hover { background: ${theme.highlight}; }
button:not(:disabled):active { background: ${theme.control}; }
button:disabled { color: ${theme.disabled}; cursor: default; }
button:focus-visible, input:focus-visible { outline: 2px solid ${theme.accent}; outline-offset: 1px; }
.page-field { display: flex; align-items: center; gap: ${theme.spacing}px; padding: 0 ${theme.spacing}px; white-space: nowrap; }
.page-label, .page-count { color: ${theme.muted}; }
input[type=number] { height: var(--control-size); padding: 0; min-width: 3ch; border: 1px solid transparent; background: transparent; text-align: center; font-variant-numeric: tabular-nums; -moz-appearance: textfield; }
input[type=number]:hover, input[type=number]:focus { background: ${theme.background}; border-color: ${theme.border}; }
input::-webkit-inner-spin-button, input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
.zoom-value { min-width: 5ch; text-align: center; font-variant-numeric: tabular-nums; }
.zoom-controls { max-width: 100%; flex-wrap: wrap; justify-content: center; }
.fit-button { margin-left: ${theme.spacing}px; border-left: 1px solid ${theme.border}; border-radius: 0 ${theme.radius}px ${theme.radius}px 0; white-space: nowrap; }
.fit-button[aria-pressed=true] { background: ${theme.highlight}; }
.stage { flex: 1; min-height: 0; overflow: auto; padding: ${theme.spacing}px; background: ${theme.surface}; }
.page { position: relative; margin: 0 auto ${theme.spacing}px; background: white; }
.page canvas { display: block; }
.options-menu { position: fixed; right: ${theme.spacing}px; z-index: 10; display: flex; flex-direction: column; max-width: calc(100% - ${2 * theme.spacing}px); max-height: calc(100% - ${2 * theme.spacing}px); overflow: auto; padding: ${theme.inset}px; border: 1px solid ${theme.border}; border-radius: ${theme.groupRadius}px; background: ${theme.background}; --control-size: ${theme.touchSize}px; }
.options-menu button { justify-content: flex-start; height: auto; min-height: var(--control-size); padding: ${theme.spacing}px; text-align: start; }
.options-menu [role=menuitemradio][aria-checked=false] svg { visibility: hidden; }
.options-menu hr { width: 100%; margin: ${theme.inset}px 0; border: 0; border-top: 1px solid ${theme.border}; }
.message { color: ${theme.muted}; padding: ${theme.spacing}px; margin: 0; overflow-wrap: anywhere; }
.password { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: ${theme.spacing}px; padding: ${theme.spacing}px; --control-size: ${theme.touchSize}px; }
input[type=password] { min-width: 0; max-width: 100%; height: var(--control-size); padding: 0 ${theme.spacing}px; border: 1px solid ${theme.border}; background: ${theme.background}; }
.password button { border: 1px solid ${theme.border}; background: ${theme.control}; }
[hidden] { display: none !important; }
@media (pointer: coarse) { .toolbar { --control-size: ${theme.touchSize}px; } }
`;
}
