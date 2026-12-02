# Save a file on the viewing device

The public `index.ts` accepts complete, already authorized bytes. It uses the existing
browser download or native sharing flow and never reads host files or changes grants.
The spreadsheet wrapper retains its 8 MiB limit, MIME types and error codes; archive
members use their existing preview limits within this module's hard 16 MiB ceiling.

The caller supplies `isActive()` to stop stale requests before device work. Native
imports and sharing availability are checked before creating a private cache directory;
that directory is removed after the OS sheet closes or fails. Browser object URLs are
released after the download starts. A returned `browser` or `shared` value records
starting the device flow, not proof that the person saved the file.

Names use a sanitized basename. The original bytes remain unchanged. Unit checks cover
size denial, disposal, names and the existing spreadsheet browser/native adapter paths.
An actual phone share sheet remains separate from browser and mocked adapter evidence.

`shareNativeFile` is the public queue for existing native file URIs. Downloads,
supplied-byte saves and generated archives use it so their OS share sheets cannot
overlap. It accepts the existing Expo share port and options without importing a
native runtime. A caller's `isActive` is checked again after earlier sheets close;
a dismissed queued request returns `false`. Failure releases the queue and stays
with the caller's existing recovery owner. The queue owns no timers or listeners.
See the [mobile reliability record](../../../../../../docs/implementation/mobile-download-reliability-20261022.md).
