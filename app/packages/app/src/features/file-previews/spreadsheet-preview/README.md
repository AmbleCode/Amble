# Spreadsheet viewing and XLSX editing

Owners and developers can modify project XLSX cell values and formulas on hosts
advertising `workspaceSpreadsheetEditing`. Select a cell, edit the formula bar and
choose **Save changes**. Saving uses the existing revision-checked file writer;
external changes retain the draft and require Reload, with discard confirmation.
The modified-tab close guard remains workspace-owned. Retained tabs preserve drafts;
app termination does not persist workbook drafts. Uploaded attachments remain read-only.

The lazy editing adapter owns a plain TypeScript draft model. Separate cell, worksheet
and XML helpers patch the original OOXML ZIP members, preserving styles, embedded
assets and content outside preview bounds. Formula caches are invalidated and Excel
recalculates on opening. Protected/merged/array/shared-formula cells and signed packages
may require an external app. New developer document access retains approved-project,
secret-path, link and revocation checks. Search/checkpoints remain text-only.
See [the editing record](../../../../../../docs/implementation/xlsx-editing-20261006.md).

Click a spreadsheet in a conversation, Files or Artifacts to open the reader,
following the existing document flow. Viewing never starts a provider or agent.
Created spreadsheets and assistant file links use the existing artifact collector
and remain discoverable when conversation history is reconstructed. The Artifacts sidebar catalog also finds these saved references.

Spreadsheet artifacts open in a full workspace file tab. The Artifacts sheet
closes after selection; navigation and closing belong to the normal workspace tab
bar. The reader adds no second tab strip or attachment header. The artifact owner
retains upload-token authorization, authorized downloads and local external-app
opening. Editable project artifacts compose the scoped project file reader directly.
Only a file reference is persisted. Hidden tabs pause reads,
and returning reauthorizes; identical bytes retain the selected worksheet and cell.

PDFs share this direct-to-tab navigation. Every other artifact has an **Open in tab**
icon in its preview; images keep their initial artifact viewer/lightbox. The
workspace tab bar remains the sole switching/closing owner for these file tabs.

`FilePane` routes XLSX, XLS, XLSM, XLSB, Numbers, ODS, CSV and TSV files into the same reader.
Numbers receives bounded ZIP/inner-IWA and table/cell preflight whenever its actual
container is detected, including renamed and malformed NUL-alias inputs. Newly supported
Numbers/XLSB file panes clear on actual runtime disconnect with a retained client object.
Existing editable XLSX drafts retain their owner. MIME-only uploads use a decoder-only
filename hint while preserving their original display/download names and edit eligibility.
Workspace files use the existing `useLiveFile`/`DaemonClient.readFile` owner, with
an 8 MiB bound and the project/device authorization described above. The pane is keyed to
computer, workspace root and path. Hidden panes stop their subscriptions; an
unchanged revision retains the worksheet, page and selection. Denied reads remove
the displayed document. Viewing uses the existing read operation.

CSV and TSV retain the existing source editor through **Preview / Source**. Both
presentations stay mounted; editor drafts, autosave, checkpoints and conflict
recovery retain their owners. Direct line navigation selects Source. Workbook
binaries never enter the text editor or draft store.

Read-only artifact previews reuse their existing download-token authorization followed by
the bounded session read on local, LAN and relay connections. Workbook buffers are
not added to the global artifact preview cache; reopening performs a fresh
authorized read. The reader's **Download** action saves those original bytes to
the device viewing the file, including when it is connected over relay. Desktop
and browsers use a Blob download; iOS/Android use the OS save/share sheet, with
temporary files isolated and removed afterwards. Downloads use current saved workbook
bytes. Editing explicitly saves back to its authorized project. Download names contain only a safe
basename. The sheet reports that a browser download started or an OS sheet opened,
not that the user completed a save. A closed/replaced view cancels pending native
handoff. Non-spreadsheet artifacts keep the existing download store; unreadable or
oversized artifacts retain that fallback as well.
Local workspace artifacts also retain **Open on this computer** for features that
an external spreadsheet app supports.

The reader follows the supplied Codex screenshot's compact document toolbar,
formula bar, grid and bottom worksheet tabs using Amble theme tokens. It offers
50–200% zoom, saved column widths and solid cell fills where the decoder supports
them, column letters, row numbers, horizontal/vertical scrolling, 100-row pages
and selectable full cell values/formulas. Formulas display
saved results; Amble does not calculate them. Macros, links and cell HTML are never
executed. Excel number formats are decoded where supported. **Reading** keeps this
existing virtualized grid; **Layout** adds saved styles, dimensions, merges and
supported local drawings as described below. Switching views retains the owner,
cell/range, find, editing input and save/conflict controls.
Encrypted workbooks require an external spreadsheet application.

SheetJS CE 0.20.3 is pinned to its official distribution in the npm lock, under
Apache-2.0. The decoder is loaded with the lazy viewer; classification has a pure
public entry at `formats/index.ts`. The viewer caps rows at 10,000, columns at 200
and sheets at 100. ZIP metadata is checked for at most 32 MiB declared expanded
data and 2,000 members before decoding. This is a declared-size check, not a
separate sandbox or a decoder wall-time guarantee. Rendering uses virtualized
rows and memoized cells.

`index.ts` exports the UI and file adapter. Parsing, device saving, viewing
and source presentation switching are separate feature files. Regression and
browser evidence are recorded in
[the implementation record](../../../../../../docs/implementation/spreadsheet-preview-20261004.md).

`SpreadsheetThumbnail` lazily composes the same decoder for the Artifacts grid, showing
the first worksheet name and up to seven rows by four columns of saved cell values.
The artifact owner supplies authorized bytes and the visible-card lifetime.

## Saved layout and media (October 8, 2026)

`viewer.tsx` keeps the workbook/navigation/editing owner and composes
`SpreadsheetSavedLayout` for the optional Layout view. Cells retain saved fonts,
bold/italic/underline, text alignment/wrapping, solid fills, supported edge borders
and decoded number formats. XLSX/ODS XML supplements the decoder's available styles;
raw HTML, macros, links and embedded code are never rendered or executed. Row and
column dimensions are bounded to 600 px each. Installed device fonts and normal
text metrics can differ from the authoring app.

Merged rectangles have one selectable anchor, position labels and an explicit
merged-cell label. They retain native selection/range/copy and arrow navigation
leaves the rectangle at its edge. The 100-row page bound remains; a merge/drawing
crossing a page is clipped to that page, with its continuation on the next page.
The scene retains scroll independently from Reading. Find and Go use the existing
workbook owner and reveal target cells before restored scrolling. XLSX editing,
revision-checked saving, conflict/reload guards, drafts, CSV/TSV Source, downloading
original bytes and host authority retain their owners. Merged-cell edit denials
are unchanged.

OOXML pictures use saved one-cell, two-cell or absolute drawing anchors. Local
ODS worksheet frames are supported. Raster dimensions/animation frame budgets and
inert SVG validation run before image rendering. Shared public Office rendering
guards are imported through `rendering/index`; package members use the existing
Apple decoder's public bounded/CRC-checked archive reader. Input stays 8 MiB,
actual/declared ZIP output 32 MiB/2,000 members, existing row/column/sheet/cell bounds
remain, XML shares the public node/text/attribute budget, and graphics share
100-item/32-million-pixel bounds, and
charts share a 10,000-cached-point budget (16 series/1,000 points per series).
Rendered cell fonts are bounded to 6–128 px before workbook zoom. Recursive SVG paint and style ancestry and
overlapping merges are denied before layout DOM. External resources are blocked.

Supported cached charts: simple clustered columns, lines and single-series pies
from OOXML caches and supported Numbers chart data. They use saved values,
available titles/colors and authored anchors; advanced chart layout, axis scaling,
effects and labels are not reproduced. At most ten category labels are shown; all
bounded cached points remain plotted. ODS embedded chart objects, drawing shapes,
groups, connectors, cropping/rotation/reflections, conditional formatting, rotated
cell text and complex fills remain explicitly unsupported in Fidelity. Reading
remains available after a typed layout refusal.

Numbers uses root-pinned `cupertino-files` 0.4.0 (MIT) through its public read-only
API only, after the existing Numbers ZIP/IWA/table preflight. Snapshot payload/object,
table/cell/style-chain, geometry and media bounds precede rendering. No save, edit,
compact or authoring API is called. Existing Numbers table tabs remain; available
cell and band formatting, dimensions, merges, images and supported charts are read.
Images/charts are placed relative to the selected table; a combined whole-sheet
canvas is not reconstructed. XLSB/XLS retain styles/dimensions/merges actually
supplied by SheetJS. XLSB additionally resolves typed workbook sheet relationships
and BrtDrawing references into the same guarded local DrawingML picture/chart
path. Binary XLS media extraction remains unsupported. Unknown authored drawing
effects and missing style fields are disclosed rather than reconstructed.

Hidden/Reading/source-replaced views abort layout delivery and release the heavy
layout snapshot/media strings and DOM. Navigation and drafts stay in the retained
owner. Disconnect/denial disposal remains with the existing parent. Decoding/native
cache reclamation is platform-owned; these bounds are not a process-memory sandbox.

Pure and prepared browser fixtures exercise real generated OOXML/ODS bytes, styled
merged geometry, number formats, media/chart placement, bounds/URL/graph denial,
actual Numbers decoding, editing/save/conflict retention and source replacement.
Independent rich examples and exact validation receipts are under
`output/file-layout-sheets-20261008`. Root owns browser/type/architecture/live and
installed-device acceptance; a pure pass is not evidence for those gates.
