# Local publishing UI

Import `index.tsx`. The public `LocalPublishPanel` composes the existing host client,
Share sheet, authenticated Studio preview and supported build-download UI. The
Publish owner supplies the selected computer, registered workspace, host label,
project name and active/hidden state. It remains mounted through destination and
layout changes; hidden panels stop their owned polling.

`local-publish-model.ts` owns draft validation, revision checks, request generations,
unknown-result recovery and host snapshots. `use-local-publish.ts` adapts connection
and polling lifecycles. `app-config-form.tsx` renders structured commands and cadence;
`local-publish-panel.tsx` renders true build/serving state and actions. The daemon
retains publishing authorization, immutable output, build and server lifecycle.

Save never substitutes an older valid value for a partial edit. A saved recipe
precedes Build; a lost result triggers inspection without automatic replay. Start
does not resume an interval paused by Stop. Open and Share retain the app's exact
workspace/reserved target rather than using a returned public URL or development
fallback. Runtime replacement and viewer revocation remain host-owned.

Model tests cover drafts, validation, late replies and unknown mutations. Themed
Chromium tests cover narrow/desktop layouts, failed rebuild with current serving,
offline state and exact Open dispatch. Component ports use controlled fixtures;
installed, physical, mixed-release and off-network behavior require separate
acceptance. The root [implementation record](../../../../../../docs/implementation/local-build-publishing-20261001.md)
owns combined check evidence, retention and release scope.
