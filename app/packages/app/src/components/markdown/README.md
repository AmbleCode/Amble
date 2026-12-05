# Markdown rendering

Updated for the October 18, 2026 source integration. `renderer.tsx` is the shared
entry for chat, file previews, plans, pull requests, comments and changelog content.
Ordinary content uses `react-native-enriched-markdown` on native and web. Keep
source adaptation, engine configuration and compatibility routing in this module;
consumers supply Markdown and its scoped workspace or document location.

## Renderer owners

| Owner                                                                         | Responsibility                                                                                                  |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `renderer.tsx`, `styles.ts`, `frame.tsx`                                      | The themed enriched renderer, native streaming head/tail, image lightbox and native link-action sheet           |
| `source.ts`, `html.ts`, `images.ts`                                           | Literal-source adaptation, HTML normalization, image RPC resolution and occurrence-specific link context        |
| `image-acquisition.ts`, `image-source.ts`                                     | Bounded image acquisition, pending/ready leases, cancellation and transient retry                               |
| `renderers.web.tsx`, `renderers.tsx`                                          | Semantic web code blocks, tables, links and Mermaid composition; platform fallback exports                      |
| `streaming.ts`                                                                | A conservative closed-head/growing-tail boundary over completed lines; document-context blocks stay together    |
| `compatibility.ts`, `compatibility-rules.tsx`, `legacy-renderer.tsx`, `math/` | Existing Amble math, interactive details, explicitly sized/aligned HTML images and custom rule/parser consumers |
| `fence/mermaid/`                                                              | The existing isolated diagram runtime, source, retry and fullscreen actions                                     |

`requiresAmbleMarkdownRenderer` selects the existing renderer for actual closed math
tokens, `<details>`, and HTML images with explicit width, height or alignment.
Explicit `rules`, `markdownit` or `enableHtmlish` props also retain their previous
renderer owner. The enriched engine's `latexMath: false` setting does not remove
Amble math support. Compatibility content retains its previous native selection
boundaries; do not claim the enriched engine's whole-message selection for it.
Detection uses actual math and HTML tokens. Fenced, indented and inline HTML examples
keep the enriched renderer. Automatic compatibility content composes the existing
file and inferred-code links, image lightbox and formatted-copy metadata.

Explicit legacy options (`rules`, `markdownit`, `enableHtmlish`, `allowedImageHandlers`,
`topLevelMaxExceededItem` or `cacheInheritedStyles`) retain the original source,
parser/rules and image acquisition owner. The shared image hook receives empty source
for these consumers, preventing duplicate acquisition or rewritten custom image input.
Known shared rules retain inherited-style caching by default; caller rules retain
their previous opt-in default. A link callback returning `false` or `void` consumes
the action; `true` continues through the existing scoped resolver.

## Message identity, measurement and selection

`message.tsx` passes a canonical source message and occurrence key to this entry.
`agent-stream/presentation.ts` no longer splits ordinary native assistant messages
into synthetic block rows. Completed native messages therefore share one enriched
text view, except for isolated Mermaid segments. During native streaming,
`splitStreamingMarkdown` keeps closed blocks in one head and updates the mutable
tail; completion reunites the content. HTML, reference definitions and other
context-sensitive blocks remain in the tail when splitting could change meaning.
Web uses semantic HTML and browser selection. Chat owns paced reveal and its web
render cap; native keeps the complete message selectable.

The message wrapper records the currently displayed text and measured width/height
with `setAssistantMessageHeight`. Virtualization prefers that bounded whole-message
cache before the retained block/image estimates. First history paint stays complete;
completion drains final text through the existing timeline and persistence owners.
See [stream performance](../../../../../docs/agent-stream-performance.md).

`assistant-block.tsx`, `use-markdown-styles.ts`, inherited text wrappers and the
patched `react-native-markdown-display` renderer remain compatibility helpers.
Their existing memo boundaries include layout/height callbacks, compare stable
style values and preserve normal content, theme, callback and custom-rule changes.
`cacheInheritedStyles` remains opt-in for custom rules and uses a fresh per-render
WeakMap; it does not cache mutable AST nodes. Structural splitting in
`utils/split-markdown-blocks.ts` remains available to compatibility/estimate owners,
not the default native presentation path. Historical measurements of avoided
`getRenderer` / `getStyle` work describe that retained renderer, not the enriched
engine's current default path.

## Links, images and retained actions

The workspace supplies `AssistantFileLinkResolverProvider`; file previews add their
source document path. Authored Markdown links resolve exactly and decode URL escapes.
Recognized inline-code paths preserve literal percent characters and use suffix
lookup. Preserve occurrence syntax through press and long-press events even when
two links have the same href. Folder opens use the existing Files/Explorer owner;
file opens, side-open, download, external-open and local App Preview actions retain
host scope and stale-workspace denial. See the [resolver](../../assistant-file-links/README.md)
and [file-link record](../../../../../../docs/implementation/markdown-file-links-20261008.md).
Executable `javascript:`, `vbscript:` and `data:` link destinations render as plain
text on web and are rejected before native press or long-press dispatch. The
remaining destinations keep their existing resolver and host authorization.

Workspace images resolve through the current session RPC, preserving relay, SSH and
local socket connections. File previews resolve relative images from the document
directory. Canonical message occurrence identity retains each image snapshot;
leases, cancellation, bounded caches and retry remain owned by image acquisition.
Image taps use the existing attachment lightbox. Own-line images become block
paragraphs before enriched parsing; images sharing a line with text stay inline.

Web code copy/highlighting uses `HighlightedCodeBlock`; native uses the library's
copy control and compiled grammars. Long values remain bounded by their content
surface. Mermaid keeps the existing isolated runtime and last valid streaming
render; its native segment boundaries limit cross-diagram selection.

## Verification

Use [Markdown rendering](../../../../../docs/markdown-renderer.md) for engine and
patch constraints. Exercise actual enriched rendering and the math/HTML/custom
compatibility route separately. Parser, resolver, image, presentation, copy/find and
height-cache tests establish their specific behavior; unit counts do not prove
frame timing, native selection or installed-device behavior. The hosted stream
smoothness test retains its p95 and reveal budgets. Native engine, keyboard,
selection, code-copy and horizontal-drag acceptance require rebuilt clients.

The October 18 intake's final affected union passes 52 suites / 605 tests; its real
renderer browser fixture passes four cases for ordinary compact/desktop content,
formula controls/copy and explicit custom-source/image ownership. Scoped format
and lint pass 83 changed source files. The final isolated Metro web export passes
with no input drift. These are component and source-bundle qualifications; the
[release ledger](../../../../../../docs/releases/release-test-ledger.md) retains all
attempts and the separate integrated/native acceptance gates.

October 18 receiving evidence: `markdown-union18` passes 36 suites / 429 tests and
`markdown-lint21` passes 83 files. Browser evidence reuses two enriched widths and
eight FilePanel cases from `markdown-browser08`, then the corrected formula case
passes in `markdown-formula-browser22` (two other cases skipped). The earlier
formula failure and import/assertion attempts remain recorded. These checks and
the passing receiving App types establish their stated source/browser scopes;
full workflows, performance and native acceptance remain separate. See the
internal feature coverage record.

## Math source and parsing

The shared parser and assistant block splitter compose `utils/markdown-math.ts`.
Closed `\(...\)`, `\[...\]` and `$$...$$` retain their existing rules.
Unambiguous same-line `$...$` now produces inline math: delimiters sit outside
words, enclose non-whitespace edges and contain no newline or backtick. Bare
numeric currency, shell variables, escaped or unfinished dollars, and code remain
literal. Link destinations retain the normal link parser; closed formulas can
render within link labels. A closing dollar immediately before `{` or `(` stays
literal to preserve adjacent shell substitutions; enclosed math groups still
work. For ambiguous numeric or adjacent-word expressions,
use the existing backslash delimiters.

Closed display rules run before Setext headings so a standalone equals-sign line
inside a matrix remains TeX. Code, quote and list rules retain their order and
container ownership; ordinary headings and unclosed displays retain normal
Markdown behavior. Tokens preserve delimiter-inclusive `markup` for source copy,
accessibility and native selectable fallback. MathJax and SVG limits are unchanged.
See the [October 18 correction record](../../../../../../docs/implementation/math-rendering-20261018.md)
for retention, regression evidence and installed-acceptance limits.
