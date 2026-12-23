/** Shared by the normal web editor and its offline native WebView. */
export const documentEditorCss = `
.amble-dots-document { color: var(--dots-foreground); font-size: var(--dots-font-size); font-family: var(--dots-font-family); }
.amble-dots-document .document-prose { outline: none; min-height: 320px; line-height: 1.8; overflow-wrap: anywhere; }
.amble-dots-document .document-prose > * { margin: 0 0 1em; }
.amble-dots-document .document-prose h1 { font-size: 1.8em; line-height: 1.3; }
.amble-dots-document .document-prose h2 { font-size: 1.4em; line-height: 1.4; }
.amble-dots-document .document-prose h3 { font-size: 1.15em; }
.amble-dots-document .document-prose blockquote { margin-left: 0; padding-left: 1em; border-left: 2px solid var(--dots-border); }
.amble-dots-document .document-prose pre { overflow: auto; padding: 1em; background: var(--dots-highlight); }
.amble-dots-document .document-prose table { border-collapse: collapse; max-width: 100%; }
.amble-dots-document .document-prose td, .amble-dots-document .document-prose th { border: 1px solid var(--dots-border); padding: .5em; min-width: 2em; }
.amble-dots-document .document-prose ul[data-type=taskList] { list-style: none; padding-left: 0; }
.amble-dots-document .document-prose li[data-type=taskItem] { display: flex; gap: .5em; }
.amble-dots-document .document-prose p.is-editor-empty:first-child:before { content: attr(data-placeholder); color: var(--dots-muted); float: left; height: 0; pointer-events: none; }
.amble-dots-document .format-toolbar { display: flex; flex-wrap: wrap; gap: .25em; margin-bottom: 1em; padding-block: .5em; border-bottom: 1px solid var(--dots-border); }
.amble-dots-document button { color: inherit; background: transparent; border: 0; border-radius: .25em; min-width: 32px; min-height: 32px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.amble-dots-document button:hover, .amble-dots-document button[aria-pressed=true] { background: var(--dots-highlight); }
.amble-dots-document button:focus-visible { outline: 2px solid currentColor; }
.amble-dots-document button:disabled { opacity: .5; cursor: default; }
.amble-dots-document .editor-hint { color: var(--dots-muted); font-size: .8em; }
.slash-menu { position: fixed; z-index: 10000; box-sizing: border-box; width: min(320px, calc(100vw - 24px)); max-height: min(340px, calc(100dvh - 24px)); overflow: auto; padding: 8px; border: 1px solid var(--dots-border); border-radius: 8px; background: var(--dots-surface); color: var(--dots-foreground); font-family: var(--dots-font-family); }
.slash-menu button { display: flex; flex-direction: column; text-align: left; width: 100%; min-height: 44px; padding: 8px; background: transparent; border: 0; color: inherit; }
.slash-menu .selected { background: var(--dots-highlight); }
.slash-menu span, .slash-menu-label { font-size: var(--dots-small-size); color: var(--dots-muted); }
`;
