# Skill marketplace

Public entry: `index.ts`. `SkillCatalogSection` mounts the marketplace above the
collapsed reviewed-import drawer and the retained skill catalog.

The marketplace is a bundled, owner-authored catalog (`curated-skills.ts`). It does
not fetch listings, install directly, or grant executable trust.

## Listings

`SkillCard` renders a thumbnail, category, title, summary and install state in a
fluid card grid (`components/fluid-grid.ts`, minimum 250 px). `thumbnails.ts` maps
each curated id to a bundled PNG; the editable SVG sources live in
`thumbnails/svg` and are rendered at 800x500. Artwork is presentation only and
carries no listing or install data. A missing thumbnail falls back to a monogram.

Category filter chips are hidden for now. Search still matches category text, so
the listings stay findable without the extra row.

Opening a card shows `SkillMarketplaceDetail` in place of the grid. The detail
describes the skill: summary, concrete coverage bullets (`highlights`), source
and the included `SKILL.md`. The `SKILL.md` row is the control that opens and
closes that file, so the file is reachable where the listing names it. This
replaces the generic import form for marketplace entries, so "Review & install"
describes the skill instead of opening the reviewed-setup drawer.

## Install

The detail owns the marketplace install: choose a project, review the exact
destination and file status, approve, then install. It drives the same
`openSetupImport` model and host `setupImport` authority as the reviewed drawer,
then refreshes the shared catalog query. The seed asks for both native roots —
`.agents/skills` (Codex and other agentskills-compatible tools) and
`.claude/skills` (Claude Code) — so one install is picked up by either agent's own
discovery. Existing content is never overwritten; a namespace conflict is reported
by the importer.

Installing needs a host that advertises `setupImport` and `setupImportTargets`.
Older hosts show the update guidance instead of failing after review.

Installed state comes from the same catalog query the editor uses
(`../use-skill-catalog.ts`), matched by skill folder name. Selecting a skill that is
already present hides the install action; it does not claim the agent loaded it.

## Data and checks

Each entry needs a valid `name` equal to its import namespace, a description, a
known category, two to four highlights and a body that avoids reference paths the
package does not ship. `sourceLabel()` and `provenanceComment()` keep the Source
row and the SKILL.md comment identical; the comment travels with the installed
file and states that the entry is Amble-authored from public practice, not copied
from a named upstream. `curated-skills.test.ts` checks those invariants plus the
setup-import secret and executable guards. `catalog.browser.test.tsx` covers
search, the description surface, opening the SKILL.md and the reviewed install.
The marketplace grants no provider, host or publication authority.
