# Office content reader

Compose `OfficePreview({ bytes, fileName, enabled })` through `index.ts` after an
existing authorized read. It never downloads, opens links, reads host files or
starts an agent. `enabled=false` hides content and cancels pending result delivery.
Unchanged byte contents retain the selected slide, section, table pages and About
this preview disclosure across
background reauthorization. Changed filename or bytes reset the reader; old parsing
results cannot reach the replacement view. The parent retains memory and revocation.

DOCX and ODT expose paragraphs, headings, lists and tables. PPTX follows the saved
presentation relationships (rather than filename order); ODP follows saved page order.
Both expose slide navigation, paragraphs, headings and tables. RTF exposes paragraph
text, Unicode, escapes and bullets, skipping opaque objects and field instructions.
Reading shows selectable content in reading order. Layout is the default view and
renders supported saved formatting and media locally.

DOCX/PPTX retain supported page or slide geometry, typography, pictures, tables
and cached presentation charts. ODF retains supported styles, page groups, tables
and positioned drawings. RTF retains direct typography, paper properties, manual
breaks and PNG/JPEG pictures. Binary DOC/PPT render typed direct formatting and
supported placed shapes/pictures; unsupported effects are disclosed. Automatic
authoring pagination, equations, complex objects and animation can differ or remain
unsupported. Font availability belongs to the receiving device.
DOCX tracked deletions and field instructions are omitted; saved field results remain
text. Reading lists currently use neutral bullets; complex RTF tables are not
reconstructed. Legacy DOC (Word 97 and later) reads the actual main-document
piece table, including compressed and Unicode pieces. Legacy PPT reads typed text
records in slide containers or SlideListWithText groups. It labels these as saved
text sections because current slide order/revisions may differ. No arbitrary
printable-string scraping or external-app fallback is implemented here.

Layout PPT navigation uses the current saved persist graph and live slide count;
Reading keeps its existing text-section order independently. A Reading-only
unsupported result does not prevent separately admitted legacy Layout. Malformed,
encrypted and limit denials never take that path. Reading limitations stay explicit.
Layout/Reading and temporary Find retain their owned selection and view positions.

The toolbar identifies Content preview (Legacy preview in DOC/PPT Reading). Its Fidelity
disclosure exposes the exact decoder-specific limitations, including legacy DOC/PPT
and ODP notes caveats, with its expanded state. Table values carry row and
column position labels. These source affordances still need the parent's final
browser/assistive-technology acceptance after this input change.

Input is capped at 16 MiB; selected ZIP members are streamed in small chunks and
checked against declared size and CRC. All archive names and declared member bounds
are validated before decompression. See exported `OFFICE_LIMITS` for aggregate, node,
depth, text, block, slide and table-cell bounds. Encrypted ZIP/ODF, malformed XML,
DTD/entity declarations, unsafe/duplicate paths and external slide relationships fail
with typed codes. XML uses UTF-8; other encodings are not supported. Reading uses
native selectable text. Layout uses sanitized local markup in an opaque surface
with restrictive CSP. Only fixed application renderer and numeric viewport scripts
are admitted by exact hashes; authored scripts, remote resources, navigation,
forms, macros and active objects are blocked. Raster frames, SVG viewport areas
and nested pictures share finite image budgets before rendering. Hidden surfaces
release their heavy DOM/media, and obsolete preparation/delivery is fenced.

Cross-feature consumers use `rendering/index.ts` for pure admission and
`surfaces/index.ts` for isolated presentation. `build:office-layout` and
`check:office-layout` generate/verify the deterministic native renderer and its
dependency notices. Source/browser evidence is separate from physical-device
acceptance. Current integration receipts are in `output/file-layout-20261008`.

OLE validation assigns exclusive physical sector ownership to metadata, ordinary
streams and the root mini-stream, requires exact padded chain lengths and exclusive
mini-sector ownership, and validates inactive directory fields too. A preflight models
the installed CFB decoder's chain-cache concatenation order and stream-copy costs,
denying projected buffer allocation above 32 MiB before CFB is called. Highly fragmented
otherwise valid OLE files can exceed that decoder work budget and require an external
application. This is a parser allocation budget, not a process-memory sandbox or a
guarantee that JavaScript/UI overhead fits in 32 MiB.

XML validation scans attribute suffixes forward once. Tags are capped at 65,536
characters, with at most 256 attributes per tag and 100,000 attributes per document.
Node/text/attribute budgets are shared across selected XML members. Unknown/illegal
character references, illegal XML code points and malformed comments are rejected;
this is bounded grammar validation, not full Office/XML schema validation. PPTX slide
IDs/targets must be unique and local before slide parsing. Output block/cell/text
counts deny incrementally before retention. DOCX cells use the same hidden-content
policy as paragraphs; PPTX explicit run breaks/cell paragraph boundaries are retained.
RTF Unicode fallback belongs to its group and does not leak from skipped destinations.
PPT TextBytesAtom uses narrow UTF-16 mapping, separately from RTF ANSI/DOC exceptions.

Rendering uses theme tokens, existing Buttons, 100-block sections and table pages
of at most 20 rows × 10 columns. Horizontal table scrolling preserves phone width;
44-point controls are accessible to touch and keyboard. The same components support
light/dark themes and enlarged text. `theme.fontSize.content` is an existing shared token.
Legacy single-byte and UTF-16 decoding uses small deterministic codecs, so these paths
do not require native TextDecoder support for optional encodings. RTF ANSI code pages
other than 1252 are rejected honestly; `\\u` Unicode text is supported.

| Retained operation                             | Owner                            |
| ---------------------------------------------- | -------------------------------- |
| Authorization, reads, downloads, tabs, uploads | Existing parent flows, unchanged |
| New inert structured content                   | `readOfficeDocument`             |
| Slide/section/table navigation                 | `OfficePreview`                  |
| Theme and control geometry                     | Existing Amble theme and Button   |

Evidence and remaining integration/browser gates:
[implementation record](../../../../../../docs/implementation/office-preview-20261008.md).

October 8 reader UI: the shared `reader-chrome` public entry supplies the single
header, format/fidelity disclosure, host mode/download/size controls, find marks,
outline rail/sheet, session text preferences and bounded copy actions. Loading and
typed errors retain the header so RTF Source remains reachable. Format caveats and
the decoder's exact limitations remain inside Fidelity. Headings use their parsed
level. Presentations use a rail on wide panes and a selected compact strip plus
sheet on narrow panes, navigating saved slides (legacy PPT: sections) without repeating
an existing slide heading. Find scans all parsed blocks and cells before selecting
the target slide, 100-block part and table page; stale hidden jumps are cancelled.

`useOfficeReader` retains find, slide, part, disclosure, scroll and per-table row/
column pages outside the rendered document DOM. `OfficeTable` displays at most
20 rows by 10 columns with bounded content-derived widths, original position labels
and TSV copy. Same-byte hide/show preserves state; byte/name replacement remains
the unchanged public wrapper's responsibility; real disconnect disposal belongs to
the parent. The pure outline/find/keys units pass (17 tests including Apple units).
New part-find and table-retention browser fixtures await root execution, as do live
dark/light and compact acceptance. No installed-device acceptance is claimed.
