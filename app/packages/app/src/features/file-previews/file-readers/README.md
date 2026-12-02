# File readers

`index.ts` composes bounded, read-only document readers into Files and artifacts.
`formats/index.ts` is the pure classification entry. Office, Apple, ebook and archive
implementations have independent public entries and load when that kind is opened.

`FileReaderPane` uses the existing project filesystem and live-file owners. Uploads
retain separate token authority and bounded session reads. Documents own their bytes
and pending requests, never the global preview cache. Actual connection loss clears
content with a retained client object; reconnect reauthorizes. Host/root/path keys and
cancellation prevent obsolete results crossing selections.

RTF retains its source editor behind Preview/Source. Display/download names are separate
from decoder-only MIME hints. Readers do not broaden grants, app-only access, XLSX
editing or remote-media transport.

See [formats, fidelity, notices and verification](../../../../../../docs/implementation/file-readers-20261008.md).
