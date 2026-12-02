# PDF previews

The PDF build reads the installed Lucide package through its exported entry and
uses exported icon subpaths. Its isolated SVG adapter accepts the 1.50 icon-data
objects while retaining local SVG nodes and bundled license notices.

Non-decorative PDF viewers report a throttled interaction marker to their owning
preview. Opaque web frames retain `sandbox="allow-scripts"`; the parent accepts
activity only from its own iframe. Native WebViews use the existing message handler.
Thumbnails emit no activity, and no document content enters the marker. This
supports the [five-minute preview closure](../../../../../../docs/implementation/preview-idle-close-20261005.md).

`FilePane` routes `.pdf` paths (case insensitive) through `index.ts` to `PdfFilePane`,
keyed by server, workspace root and file. The existing live-file owner reads bytes
through `DaemonClient.readFile`, with its existing authorization and byte bounds
(50 MiB web/desktop, 10 MiB native). PDFs never enter the source editor, including
PDFs a host classifies as UTF-8 text. Single-file previews and Files multi-open use
the same route.

PDF artifacts open directly in a normal workspace file tab. The artifact feature
composes the public `FilePdfPreview` byte renderer after its original workspace or
upload token authorization and bounded session read, including on relay routes.
`formats/index.ts` exposes pure classification and the same byte limits to both
owners. No upload reference skips upload authorization through an ordinary workspace
read. Retained artifact PDFs preserve page/zoom when fresh bytes match; a refused
refresh removes the frame. Download and local external opening remain with the
artifact actions owner and its existing route restrictions.

The reader defaults to continuous scrolling with selectable text. **Options**
contains **Continuous scrolling** and **Single page**, alongside **Download**
and, on web/Electron, **Print**. Changing mode keeps the current page, zoom and
unlocked document without another read. Previous/next and direct page entry
still navigate in either mode. Zoom, fit width and local password entry retain
their existing controls. The toolbar uses
the installed Lucide icon nodes, app theme tokens and shared control geometry.
Controls wrap in narrow panes and use 44px targets for coarse pointers. The zoom
percentage reflects the rendered PDF scale; Fit width indicates the active mode.
All labels are translated in the nine supported locales.

The lazy viewer loads the checked-in `runtime.gen.ts`. Its sandboxed iframe on
web/Electron has an opaque origin; native uses the existing WebView dependency
with a blank base URL, disabled persistent storage and a navigation guard. The
embedded CSP denies network access. The bundle supplies PDF.js, its handler,
character maps, standard fonts and image codec data locally. No external PDF
service, worker CDN, document upload or host filesystem URL is involved. PDF
JavaScript, external links and interactive forms are not installed. Browser form
submission stays disabled; password entry calls the PDF decoder locally.

Rendering happens inside the isolated document using PDF.js's local handler,
not a dedicated worker thread. A canvas is bounded to four million pixels and
8192 pixels per dimension; zoom is limited to 25–400% of fit width. Switching
or scrolling cancels obsolete rendering and releases distant page resources.
`pages.mjs` owns placeholders, lazy mixed-size geometry, the visible render
window and one adjacent page on each side. Canvas density also accounts for a
16-million-pixel render window; it never pre-renders the full document.
Closing the frame disposes the reader. Hidden tabs stop file subscriptions;
the retained document keeps its page, zoom and unlocked state when its revision
is unchanged. A denied refresh removes the document. There is no persistent
PDF or password cache.

Download is injected by the Files or artifact owner and retains the existing
host-scoped download token and transfer path. Only the owning frame and current
document identity can invoke it; thumbnails accept no actions. A ready PDF's
artifact Download moves into Options, while failed previews retain the footer
fallback. Local external opening stays with the artifact owner.

Print rasterizes every page sequentially at up to 150 DPI, independent of mode,
zoom and the visible render window. The browser parent accepts ordered PNG data
only into a separate `allow-same-origin allow-modals` frame **without scripts**;
the opaque reader sandbox stays `allow-scripts`. The print document denies
network, scripts, forms and objects. Preparation is bounded to four million
pixels per canvas, 64 MiB of encoded images and 10,000 pages; failures report
`PDF_PRINT_FAILED` with download guidance. Closing/replacing the reader, finishing
printing or a two-minute timeout disposes the print document. Mixed page sizes
use the first page's paper size. Native readers retain Download/save/share and
external-app printing; there is no native in-reader Print command.

Read failures keep the existing Retry action. Malformed PDFs have
`PDF_LOAD_FAILED`/`PDF_RENDER_FAILED` diagnostics and download guidance. Hosts
that return metadata without bytes show an explicit unavailable message. Existing
Files menus retain Download and the other file actions. Editing, annotations,
form filling, signatures and PDF text search are outside this reader's scope.

## Maintaining the bundle

The PDF-owned Node producer lives in `scripts/build-pdf-viewer.mjs`. It imports
the module's internal script-text helper with its explicit `.ts` extension so
native Node can resolve it without loading an existing generated digest. The
public runtime-policy entry retains the same script-text and digest exports.

Run `npm run build:pdf-viewer` in `app/packages/app` after changing renderer
sources, PDF.js or Lucide. `node scripts/build-pdf-viewer.mjs --check` verifies the
generated output. Foundation app dependency builds regenerate it before web,
desktop and native release builds. Complete dependency and asset license texts
are embedded in the shipped runtime string. Do not edit generated output.

The build adapts Lucide's `createLucideIcon` to return its SVG nodes; React Native
itself is not included in the frame. PDF.js APIs are documented in the
[official examples](https://mozilla.github.io/pdf.js/examples/) and
[API reference](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html).

`preview.browser.test.tsx` exercises the production pane and actual PDF renderer
with synthetic documents, including an encrypted document. `browser-commands.ts`
lets Playwright inspect the opaque frame without loosening its sandbox. Transport
and unrelated native-module boundaries are mocked. `document.test.ts` checks
escaping, CSP and native navigation refusals. Physical iOS/Android and installed
Electron qualification remain separate from this browser evidence.

The scrolling/options behavior and retention map are recorded in
[the implementation record](../../../../../../docs/implementation/pdf-scrolling-options-20261007.md).

The Artifacts sidebar grid also composes `FilePdfPreview` in thumbnail mode: first page,
fit to both dimensions, no toolbar/text layer/password focus, and at most 250,000 canvas
pixels. The grid owns its stricter read limit and visible-card lifetime. Full document
viewers retain their existing controls and bounds.
