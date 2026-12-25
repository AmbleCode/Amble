# Selected project documents

Project context → Knowledge composes `index.ts`. The project-memory owner stores
only the explicit document selection in the portable brief; source content is not
copied into it. `search.ts` performs literal local text search over those selected
paths using existing `readFile(cwd, path, undefined, 65536)`. No directory crawl,
embedding service, provider process or cloud index is created.

Selection and relative source paths belong to the current workspace checkout `cwd`.
Different worktrees are not automatically shared, and no device synchronization is
claimed. Existing source selections stay in place. The pure
`project-memory/contracts.ts` public entry supplies path validation without importing
the memory panel or causing a feature UI cycle.

Up to 12 selected relative Markdown/text/JSON/YAML/TOML documents are read, each
bounded to 64 KiB. Input hygiene rejects absolute/drive/UNC/parent paths, hidden,
private and generated folders; host authorization/canonical root policy remains
the authority. Each unavailable source is named separately without leaking the
host error. Failed/denied reads are never counted as successfully searched sources.
The search shows at most 30 bounded matching line excerpts, plus a limit notice.

Passages cite the selected path, actual line number and the revision returned
with the bytes read. A host without revision evidence cannot supply a passage.
**Add selected passages to request** re-reads each selected source under current
authorization and refuses changed/deleted/denied documents before calling the
existing unsent-request owner. A removed source invalidates retained results.
Queries and document-path drafts survive tabs and closing/reopening; late replies
after visibility, client or source-selection changes are discarded.

This is reference data, never permission or new system instructions. It does not
promise semantic retrieval, automatic memory, runtime document watching or strict
in-root symlink denial beyond the existing gateway. See the project-memory guide
for current `.amble` remote-grant and gateway limitations.

Unit tests cover path denial, size/revision refusal, explicit selection, citations,
partial failure, bounded work, source change/removal and late replies. The sibling
project-memory browser integration suite exercises the reachable themed sheet at
desktop and compact widths using host fixtures. Actual host/device acceptance
remains separate.
