# Bots page tracking (comparison only)

Public entry: `index.ts`. `compareTrackedPage(previous, pageText)` decides whether a tracked page
changed between two checks and, if so, writes a short "New / Updated / Removed" summary. It is a
pure function: no network request, storage, timer, listener, model or authority.

Includes MIT-licensed work, Copyright (c) 2026 OpenFuse contributors:

- `upstream/page-diff.ts` is byte-identical to `apps/server/src/engine/page-diff.ts`. Its
  upstream test is `upstream/page-diff.test.ts` (runner import changed only).
- `index.ts` holds the "change" decision
  (`apps/server/src/engine/service.ts`): first check saves a baseline, equal text is unchanged,
  a change in relative times only ("3 minutes ago") is quiet, anything else is a changed result
  with a line diff. Any other number change (price, stock, version) is news.
- The licence text
  is `legal/licenses/openfuse-67580f1-MIT.txt` and `upstream/LICENSE`.

Bounds: page text is cut at 24,000 characters (the public page reader's bound) and reported as
`truncated`; saved state is two digests and at most 2,000 lines of at most 300 characters.

## Not wired yet

Nothing calls this module. A request to create, check and read trackings needs an Owner-only
transport (a new optional `song.*` request in `packages/protocol`, capability-gated) which has not
been decided; see `docs/implementation/stage6-openfuse-20261122.md` "Stopped for a decision".
A tracking will read pages only through `integrations/public-pages` (the host-owned reader used by
`read_bot_public_sources`) or an existing Bots connection source; this module never fetches.

Tests: `index.test.ts`, `upstream/page-diff.test.ts`.
