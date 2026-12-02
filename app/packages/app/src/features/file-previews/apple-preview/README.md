# Apple document preview

`index.ts` exports `ApplePreview({bytes, fileName, enabled?})` and the pure model.
`decoding/index.ts` provides model and safety APIs without importing React/native
modules. Numbers belongs to `spreadsheet-preview`; this feature handles Pages and
Keynote. Every input is authorized and downloaded by the caller's existing owner.
Disabled previews pause decoding and render no document DOM while retaining their
trusted viewer state; replacing bytes replaces the model.

The reader prefers `QuickLook/Preview.pdf` and composes the established PDF reader,
including its script/network policy. Without a PDF, recognized legacy XML paragraph
elements or IWA text storage messages yield selectable, virtualized text. If no text
is available, a validated PNG/JPEG saved thumbnail may be shown. This is read-only.
Saved previews may be stale; thumbnails may omit pages/slides. Extracted text can
include presenter notes and template text and does not reconstruct document order,
slide grouping, formatting, charts, embedded tables or media. Unknown versions,
encrypted inputs and malformed documents receive fixed diagnostic codes and PDF
export guidance. No printable-string scan is used as a support claim.

Limits: 16 MiB source, 32 MiB combined ZIP/IWA expansion, 2,000 ZIP members,
100,000 IWA records, 100,000 protobuf fields per message, 1,000,000 text characters,
10,000 text blocks, XML depth 128, one thumbnail of at most 16 million pixels
(each side at most 12,000). Numbers additionally preflights 10,000 rows/200 columns
per table before SheetJS, which does not honor its normal row option for Numbers.
Numbers also caps the document at 100 tables and two million declared cells total.
Oversized Numbers tables are rejected rather than silently fully decoded.

ZIP local output is streamed in small compressed chunks, bounded cumulatively and
checked against central sizes and CRC32. Paths, duplicates, encryption, ZIP64,
multi-volume and unsupported compression are refused. Inner `Index.zip` shares the
same budget. Snappy allocations are checked before allocation; malformed copies,
framing and UTF-8 fail closed. XML DTD/entities are forbidden; only built-in and
numeric character references become literal text. No filesystem extraction,
document script, macro, external image, URL navigation or XML entity resolution.
Bounds mitigate resource pressure; parsing runs locally and is not a process sandbox
or a hard CPU deadline. PDF validation/render limits remain PDF-owner controlled.

Modern Pages/Keynote without a saved PDF default to local Layout through the pinned
read-only `cupertino-files` 0.4.0 API after ZIP/IWA/wire/style-work preflight. Pages
retains supported typography, margins, manual breaks, tables and cropped images;
Keynote retains supported saved slide placement, text, pictures and cached charts.
Unsupported effects are disclosed. Automatic Pages pagination and unavailable
fonts can differ. Legacy XML continues to use Reading; saved PDF/thumbnail owners
remain unchanged. Layout and Reading retain separate state, Find temporarily uses
Reading, hidden surfaces release their media, and replacement sources fence old work.
Pure decoding and UI surfaces use their explicit public entries.

`cupertino-files` is MIT; fflate (MIT) and existing SheetJS (Apache-2.0) retain
their installed notices. Snappy/protobuf readers were independently written from
format documentation. Fixture attribution and original MIT license live in
`fixtures/`. Test/evidence and integration requirements are recorded in
[the implementation record](../../../../../../docs/implementation/apple-file-preview-20261008.md).

October 8 reader UI: `viewer.tsx` composes the shared header during loading, fixed
typed errors, saved PDF and thumbnail modes. Saved PDF bytes still go directly to
`FilePdfPreview` unchanged. Thumbnails compose the existing `ZoomableImage` owner.
`text-reader.tsx` uses a virtualized FlatList and cancellable shared find with marked
matches across all text allowed by the existing one-million-character parser bound.
No numbering implies reconstructed slides or layout. Find query, selected match,
text page, scroll, Fidelity disclosure and duplicate preference survive authorized hide/show;
hidden readers render no document DOM. The parent's unchanged identity/disconnect
owners reset or dispose data. Session text size/spacing/width use the root provider.

Exact duplicate hiding defaults off, is reachable through More actions, and explains
that real repetitions may be hidden. It never changes parsed text and can be undone.
The default find source includes every original repetition. `text-model.test.ts`
checks original positions, optional duplicate handling and search at the end of the
parser text bound. Scoped units pass; actual browser, thumbnail zoom, saved-PDF,
scroll restoration and installed-device acceptance remain root-owned and pending.
