# Everyday file reader examples

[Open the latest live before-and-after gallery](../../output/file-viewers-root-20261008/gallery.html): all 19 samples at desktop and compact widths, plus six real light-theme captures. [Capture links](../../output/file-viewers-root-20261008/captures.md) identify their evidence. The earlier offline gallery below remains historical.


[Open the offline preview gallery](gallery.html) to browse all 19 samples with
actual source browser captures. Choose Desktop · light or Phone · dark, expand a
sample row, and use Full size for a closer look. Page colors follow your system
or the Light/Dark choice. Captures and sample downloads are embedded, so the
gallery works without an image server or external fetch.

Open these files from Amble's **Files** surface, attach one to a conversation, or
open its artifact tab. Each is actual format data. The library contains 19 samples
covering every newly requested format; it adds no host service, provider run or
preview permissions. Download/read/share authority stays with the normal app owners.

Start with [proposal.docx](proposal.docx), [roadmap.pptx](roadmap.pptx),
[budget.numbers](budget.numbers), [field-guide.epub](field-guide.epub), and
[deliverables.zip](deliverables.zip). The machine-readable [manifest](manifest.json)
maps every file to its reader, purpose, expected text, fidelity and SHA256. The gallery
uses actual source browser previews; installed-app and physical-device acceptance
are separate.

| File                                                   | What to look for                                                                 |
| ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| [proposal.docx](proposal.docx)                         | Proposal headings, numbered items, delivery table and Unicode                    |
| [legacy-unicode.doc](legacy-unicode.doc)               | Logical piece order and mixed ASCII/UTF-16: α, Ω, 日本語                         |
| [report.odt](report.odt)                               | Quarterly report, bullet list and results table                                  |
| [memo.rtf](memo.rtf)                                   | Team memo, bullets and RTF Unicode controls                                      |
| [roadmap.pptx](roadmap.pptx)                           | Three-slide roadmap with title/body text and navigation                          |
| [legacy-slides.ppt](legacy-slides.ppt)                 | Two typed saved text sections, including Ω                                       |
| [roadmap.odp](roadmap.odp)                             | The same roadmap in OpenDocument presentation format                             |
| [notes.pages](notes.pages)                             | Real Pages fixture: “hello pages” and its second paragraph                       |
| [notes-saved-preview.pages](notes-saved-preview.pages) | Real Pages package with a separately authored saved PDF preview                  |
| [presentation.key](presentation.key)                   | Real Keynote fixture: search for “hello keynote”, “first bullet”, “second slide” |
| [budget.numbers](budget.numbers)                       | Budget/Milestones worksheets, saved numeric totals                               |
| [budget.xlsb](budget.xlsb)                             | The same workbook in actual Excel binary workbook format                         |
| [field-guide.epub](field-guide.epub)                   | Two readable chapters: Start small / Review together                             |
| [deliverables.zip](deliverables.zip)                   | Browse and preview the three safe archive members                                |
| [deliverables.7z](deliverables.7z)                     | Same members in bsdtar-produced 7Z                                               |
| [deliverables.tar](deliverables.tar)                   | Same members in authored USTAR                                                   |
| [deliverables.tgz](deliverables.tgz)                   | GZIP-compressed USTAR, with the short `.tgz` extension                           |
| [deliverables.tar.gz](deliverables.tar.gz)             | Identical GZIP/TAR format with the compound extension                            |
| [deliverables.rar](deliverables.rar)                   | Authored RAR5 store-only members, with real header and file CRCs                 |

Archives contain `guide.txt`, `budget.csv` and `swatch.png`. The 64 × 48 PNG is a
small code-generated color swatch, not an app mockup. The editable source copies
are in [archive-members](archive-members). Archives contain regular files only:
no links, scripts, macros, external resources, encryption or extraction commands.

## Fidelity and provenance

Modern DOCX/PPTX are connected OPC packages, with content types, root/document
relationships and supporting styles/numbering or slide master/layout/theme parts.
ODT/ODP have their first stored mimetype, manifest, content, styles, metadata and
settings. EPUB has its first stored mimetype, container, OPF, navigation and two
spine chapters. Package checks establish structure, not external authoring-app or
schema-conformance certification. Amble previews content rather than original layout.

Legacy DOC/PPT are **minimal typed binary demonstrators** generated here, not files
authored or accepted by external Word/PowerPoint. They exercise the actual FIB/piece
table and SlideListWithText record readers. They are not printable-string scraping,
empty files, or PDFs with Office extensions. External applications may request repair
or refuse these deliberately minimal legacy demos.

`notes.pages` and `presentation.key` are renamed, byte-identical MIT fixtures from
[alfredchiesa/nim-iwork](https://github.com/alfredchiesa/nim-iwork/tree/60a8e875692ac934956cdb5b39f88e557c97cca4/tests/fixtures).
The original license is retained in [NOTICES/nim-iwork-LICENSE.txt](NOTICES/nim-iwork-LICENSE.txt).
Keynote extraction may include template and presenter-note text; it does not claim
ordered slides. The saved-preview variant repackages the real Pages fixture and
adds an authored `QuickLook/Preview.pdf`; it is explicitly a saved preview, not
Apple's current document layout. [saved-QuickLook-Preview.pdf](saved-QuickLook-Preview.pdf)
is the actual embedded PDF and is provided separately for inspection.

Numbers/XLSB are written by installed SheetJS CE 0.20.3. Numbers uses the installed
`xlsx.zahl.js` template; retain [NOTICES/SheetJS-APACHE-2.0.txt](NOTICES/SheetJS-APACHE-2.0.txt).
They demonstrate saved values; Amble does not calculate formulas, and SheetJS may
omit formula tokens when writing these formats. No template is passed off as a
handcrafted Apple document. RAR5 is independently authored from the official
[RAR5 format description](https://www.rarlab.com/technote.htm); no UnRAR code was
copied and no commercial archiver was installed. Dependency/legal owners stay unchanged.

## Reproduce and validate

From the repository root, with the existing foundation dependencies installed:

```powershell
node examples/file-readers/generate.mjs
node app/node_modules/vitest/vitest.mjs run --config examples/file-readers/vitest.config.ts --maxWorkers 1
```

The generator writes only this sample directory, or an explicitly supplied path
inside `output/file-reader-examples-20261008/`. It overwrites its named generated
files and never recursively deletes anything. 7Z needs Windows' built-in `tar.exe`
(bsdtar with 7zip writing); on another platform set `FILE_READER_TAR` to an existing
bsdtar executable. No dependency installs, GUI apps or provider runs are needed.
Timestamps and template color generation are fixed. The manifest records tool
versions, generator source hashes and the Numbers template hash; other tool versions
can produce different bytes. Reproduction evidence distinguishes measured byte
identity from merely repeating the instructions.

The 7Z producer copies entries from the authored deterministic USTAR via bsdtar's
`@archive` input, so Windows access/change timestamps do not leak into the result.
The final same-tool reproduction matched **all 26 sample/support files**, with
identical manifest data. `output/file-reader-examples-20261008/reproduction.json`
records the comparison. No archive member was extracted to disk for that conversion.

Validation runs the actual Office/Apple/EPUB public pure exports, the spreadsheet
owner's exported `readSpreadsheet` (its current public index exposes UI only), and
the public archive APIs. Only presentation/lifecycle modules are mocked to load
those entries in Node; no decoder/content result is mocked. 7Z/RAR use actual
hash-checked, 128 MiB-capped libarchive WASM. Member byte equality, text/image previews,
saved cells, slide/chapter counts, file hashes, mimetype ordering and connected OPC
relationships are checked. No document member is written to disk by validation.

[Validation and handoff record](../../docs/implementation/file-reader-examples-20261008.md).

## Rebuild the gallery from existing captures

```powershell
node examples/file-readers/generate-gallery.mjs
```

This reads the existing sample manifest, verifies every original sample hash, and
embeds the 38 existing `previews/*.png` captures and 19 sample downloads. It writes
only `gallery.html` and gallery evidence under `output/file-reader-examples-20261008/`;
it never regenerates or modifies sample/capture binaries. Capture and gallery SHA256
plus embedded-byte verification are in `gallery-hashes.json` there.

To use the actual interactive readers, open **examples/file-readers** in Amble's
project Files panel and select a sample. The gallery contains still captures, with
native keyboard/touch disclosures and enlargement controls. Root owns its final
browser/visual inspection. Capture filenames identify the 1200/light and 390/dark
cases; PNGs are pane crops (their measured image dimensions are recorded separately).
All provenance/source/licensing links above remain with the samples.

This gallery section is a separate documentation append. The original sample
generator preserves this README; it does not rewrite it. The gallery generator
reproduces HTML/evidence from existing samples/captures, leaving the original 19
payload hashes and their passing reader validations unchanged.
