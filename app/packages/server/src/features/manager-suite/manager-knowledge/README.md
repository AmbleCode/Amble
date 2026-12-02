# Selected Manager knowledge

Import through `index.ts`. The host supplies a current task/proposal/manifest-bound
selection, source authority and the existing authorized filesystem/connector reads.
An explicit page contains at most twelve selected IDs. No source list is sliced
silently, no directory is searched, and selection grants no read access.

`extractSelected` returns the shared `ManagerSourceEvidence` contract. Local evidence
binds actual bytes, gateway revision and SHA-256; connector evidence is a bounded
content snapshot with a trusted connection generation, not a source revision.
Connector reads require Owner and `daemon.manage`. Every source also requires its
project's current `workspace.read` authority. Missing ports never produce snippets.

Office, spreadsheets, Apple documents and PDF use the real neutral package decoders
in one disposable worker per source. Reads are serial and have format/aggregate
byte and excerpt bounds. Worker timeout, heap limits, cancellation and disposal
belong here; this is not an OS/process-memory security sandbox. Content locators
retain saved values/text and truthful omissions. Macros/links/formulas are inert.

Spreadsheet content packs actual non-empty saved cells into row/range passages, sorted
by row and column with each cell coordinate retained in text. Long rows split at cell
boundaries; a single long cell splits into coordinate-bearing encoded-text segments.
Splitting alone does not imply cropping. Parser omissions and actual excerpt/scan
limits remain explicit, within the same 30-passage/1200-character/24,000-character bounds.
Cached formula values are retained without recalculation.

`decodeManagerContent(bytes, filename, signal)` exposes this same bounded decoder to
authorized output inspection. It grants no file access and opens no paths; its caller
must supply actual bytes from the existing filesystem owner and retain authority checks.

Actual source bytes/content are re-read before delivery. The required synchronous
`assertSnapshotCurrent` port fences that refreshed revision/connection generation
after asynchronous work. The host must bind it to its real source owner; a no-op
fixture does not establish host acceptance. `revalidateSelected` re-reads under
current admission and refuses stale or fabricated retained passages.

`close` cancels owned in-flight work; `settled` drains its disposal. These leaves
do not own task persistence, dispatch, a provider, project registration or remote
transport. Live-provider, installed-device and remote-background acceptance remain
with their integration owners.
