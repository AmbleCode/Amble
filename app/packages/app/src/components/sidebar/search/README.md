# Sidebar search

The sidebar's "Search anything…" field and its inline results. It finds navigation destinations,
projects, chats, Settings destinations and computers, and replaces the sidebar's ordinary
navigation and workspace list while a query is active. It never opens the command center: files
and commands stay in that palette, reachable with its keyboard shortcut.

`index.ts` is the public entry. It exports the field, the results list, the visibility hook, the
pure ranking model and its types.

## Wiring

- `left-sidebar.tsx` renders `SidebarSearchField` above navigation and swaps
  `SidebarSearchResults` in for navigation plus the workspace list while the query is non-empty.
  The field hides with the Search item in Appearance; the results gate on the same flag so a
  half-typed query cannot strand the sidebar without a field.
- `sidebar-nav-rows.tsx` and `guided-sidebar-navigation.tsx` no longer render a Search row. The
  Developer rows take a `leading` element so Library sits above the user-ordered rows.
- `stores/sidebar-search-store.ts` owns the query because the field and the results list render in
  different parts of the sidebar tree.

## Data sources

- Projects and chats come from the existing sidebar projection (`useSidebarModel().allProjects`
  plus hydrated entries). Ranking puts visible title/subtitle matches above hidden keywords such
  as the on-disk path, branch or prompt preview.
- Settings use `screens/settings/settings-catalog.ts`, `task-groups.ts` and `settings-search-build.ts`, the
  same index the Settings rail searches. A result navigates to its destination and, for a
  row-level match, requests the same reveal anchor the Settings search uses. Host sections scope
  to the active computer; other computers match as computer rows.
- Navigation results are the visible built-in nav items plus Library and Settings.

## Tests

- `model.test.ts` — ranking, visible vs keyword fields, per-token requirements, tie order, groups.
- `sidebar-search-results.browser.test.tsx` — grouped render, row selection and query reset, the
  empty state with the query.
- Sidebar suites (`sidebar-nav-rows`, `sidebar-header`, `guided-sidebar-navigation`) cover the
  removed Search row and the `leading` Library row.

## Verified so far (2026-09-21)

- `npx vitest run --project unit` on the search model, Settings search and i18n suites: 70 passed.
- `npx vitest run --project browser` on the sidebar suites and the results component: 14 passed.
- `npm run typecheck --workspace=@getpaseo/app`: no errors in the touched files. Pre-existing
  errors remain elsewhere (jsdom declarations, unrelated screens).
- `pnpm test:architecture`: passed, no foundation boundary violations in 3581 source files.
- `npm run lint` on the touched files reports only the pre-existing `eslint-plugin-react-perf`
  findings; the new search module is clean.

## Phone field sizing (2026-09-22)

The compact sidebar stacks the field in a column, where native resolved the shared field's
`flex: 1` height from its flex basis (0): the field collapsed to its padding and drew the text
outside the border. `search-field.tsx` now sets a content-height `minHeight` (input line box,
vertical padding and border), and Yoga clamps the flex basis with it (`CalculateLayout.cpp`,
`boundAxisWithinMinAndMax`).

Reproduced on the connected Android device (SM-A505G, `net.lyrestudio.lyre` 0.1.3): the field
measured 37 device px (14 dp) in the sidebar and 89 px (34 dp) on the Library screen — same
component, row vs column parent. `sidebar-redesign.spec.ts` now asserts the compact field's
34 px height and its drawer inset.

## Remaining steps

Verification not yet run:

- [ ] Confirm the phone field sizing on a rebuilt device (Android and iOS): the field must render
      at its 34 px content height in the sidebar. `sidebar-redesign.spec.ts` also cannot run while
      `new-workspace-screen.tsx` is mid-edit (`BADGE_HEIGHT is not defined`); that crash is
      unrelated to this module.
- [ ] Playwright e2e for the updated flows: `sidebar-redesign.spec.ts`,
      `sidebar-nav-settings.spec.ts`, `guided-sidebar.spec.ts`, `plugin-workspace-panels.spec.ts`,
      and the command-center specs now that `openCommandCenter` presses `ControlOrMeta+K`.
      `sidebar-nav-settings` expectations now order Search (the field) before the rows.
- [ ] Installed-desktop screenshot for the UI-comparison gallery; the Library concept shows the
      sidebar search bar, and the gallery has no current capture of it.
- [ ] Compact keyboard acceptance on a physical phone: focus, tab order, clear, and drawer
      swipe-close while results are showing.
- [ ] Settings reveal from a sidebar result on desktop and compact, for example "Interface font"
      focuses the anchored control and not the section top.
- [ ] A perf check with a large project/workspace count; ranking runs per keystroke and the
      Settings index rebuilds when hosts or translations change.

Decisions still open:

- [ ] Keyboard model inside the field: no arrow-key or Enter navigation, no Escape-to-clear, and
      the Search shortcut still opens the command palette rather than focusing the field.
- [ ] The compact overflow menu keeps a Search row that opens the palette, duplicating the inline
      field on phones.
- [ ] Settings host sections for computers other than the active one.
- [ ] Combobox/listbox accessibility for the results list; rows are plain buttons today.
- [ ] The Library content's "Find a project…" field is still a project filter. If it should be
      the global search instead, that is a separate change.

## Limits

- The Playwright flows in Remaining steps produce the browser evidence; the phone field sizing
  sections above record the device evidence gathered so far.
- Plugin sidebar items are not searchable and stay in their own rows.
