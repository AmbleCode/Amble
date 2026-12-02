# Chords client extensions

`index.ts` is the public host entry. The evaluator supplies the client bridge at
`@lyre/plugin/client/chords`; its existing SDK alias also accepts
`@getpaseo/plugin/client/chords`. Plugins declare `chords-v1`. This is an additive
registration surface, not another plugin loader, editor schema or host service.

The product placements below are wired. Import host adapters, slots and the theme
hook through `./extensions/index`. `uiux.browser.test.tsx` exercises the real
landing, settings, library, document, badge and slash-menu placements; the tests
here retain the registration, failure-isolation and lifetime contracts.

## Common scope

Every slot receives `serverId`, `access`, `visible` and `selection`. Forward the
existing screen `useDotsAccess` result; only `allowed` mounts contributions.
Never infer access from visibility. Forward the selected bot/Space's actual
computer id. With no selected computer, pass null rather than picking another
computer. Global Chords settings uses the existing `actions.profileHostId` selection; a
missing selection shows no plugin section. Do not broadcast plugins from all hosts.
`ChordsExtensionEnvironment` is composed only below the existing screen access gate
and defaults to unavailable outside it. Scope hooks intersect retained-panel activity.

`visible` intersects foreground app, screen, pane and disclosure visibility.
Hidden slots unmount plugin components and abort export signals. Components own
their effects and cleanup; trusted unsandboxed plugin code can ignore a signal,
but a late result cannot be returned for a changed selection or hidden slot.
The hook returns only whitelisted current bot/Space/page ids and names/titles,
never page contents, a directory, credentials or host operations. Components can
capture their setup `client.rpc` for their own existing RPCs; this bridge creates
no additional RPC or filesystem access and no global API provider.

## Slot wiring

| Point                        | File and exact owner location                                                                                                                            | Slot and additional props                                                                                         | Retained owner                                                                                                                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bot landing chips            | `dot-home.tsx`, `Specialists` landing (`song-conversation-landing`), in composerDock after the composer and validation feedback                             | `slot="quick-actions"`, `render({contribution,activate})`, `fillDraft(text)`                                      | Render existing suggestion/button control; route draft through the existing text request/composer editing session and fallback input handle, preserve other drafts, never call `prepareChat` or Send            |
| Chords settings sections     | `song-settings.tsx`, `BotsSettingsContent`, after the built-in sections and before Advanced                                                              | `slot="settings"`                                                                                                 | Plugin component uses `@lyre/plugin/client/ui` SettingsSection/Card/Row controls; existing defaults, backup, restore and advanced actions stay reachable                                                        |
| Space panels                 | `space-workspace.tsx`, `SpaceLibrary`, beside its library content after the existing Space actions                                                       | `slot="panels"`, `location="space"`, `selectedPanelKey`, `selectPanel(key)`, `renderTab({contribution,activate})` | Host owns panel selection; default null mounts no plugin panel. Built-in library stays mounted and available alongside the selected supplemental panel                                                                                                        |
| Page panels                  | `space-workspace.tsx`, `PageDocument`, beside the document after its existing toolbar                                                                    | Same panel props, `location="page"`                                                                               | Mount only the selected supplemental plugin panel; the document/source/chat controls and editor stay mounted. Document closes the panel without remounting the editor                                                                                                    |
| Bot row badge                | `bots-overview/` (retired: the grid that mounted it was removed; `location="bot-row"` has no mount)                                                                                              | `slot="badges"`, `location="bot-row"`, `render(badge,key)`                                                        | Existing row layout and icon; plain read-only text, never a new agent status claim                                                                                                                              |
| Overview badge               | `bots-overview/pets-roster.tsx`, each Bot card on the Bots home                                                                                                         | Badge props with `location="overview"`                                                                            | Scope selection to that bot; preserve canonical activity counts                                                                                                                                                 |
| Page export formats          | `space-workspace.tsx`, `PageDocumentMenu`, following Download Markdown                                                                                   | `slot="export-formats"`, `getMarkdown()`, `render({contribution,convert})`                                        | Explicit action awaits convert; null means no save. Pass result through `device-file-save`, using sanitized title+extension, MIME, size and current-selection guard. Never treat conversion as a completed save |
| Editor slash/block additions | `document-editor.web.tsx`, `DocumentEditorView`, adapt entries into `upstream/editor/slash-commands.ts` existing menu; native adapter remains host-owned | `slot="editor-blocks"`, `render({key,contribution,activate})`, `insertMarkdown(markdown)`                         | Use scoped key for duplicate command names, keep built-ins, normal editor Markdown insertion transaction/selection replacement/undo; no direct TipTap object, executable schema or conversation command         |
| Chords theme overrides       | `screen.tsx` allowed-content subtree, after its existing access gate                                                                                     | `useChordsThemeOverrides(commonScope)`                                                                            | Compose existing color/radius tokens through the shared Chords style owners; no global theme mutation, fonts or icon changes                                                                                     |

Quick actions retain the composer's 16,000-character limit: an oversized action
shows feedback and preserves the existing draft. The slot never saves or sends. Export strings are capped at 400,000 UTF-8 bytes;
only the explicitly requested page's current Markdown enters its converter.
In-flight export requests suppress duplicate calls per contribution. Navigation,
hide/show, revocation and unload suppress late results. The save owner must also
retain its current-selection guard during its own asynchronous save operation.

Editor contributions are Markdown block templates. Custom executable editor node
schemas are intentionally outside this v1 surface. Native's generated offline
editor must not execute plugin code: a host adapter may send a selected literal
template through its existing validated bridge. The web adapter is wired through the existing slash menu, normal Markdown insertion
transaction and undo, with namespaced entry identities and plugin labels. Unsupported
templates are rejected before insertion. Native editor behavior is unchanged; no
plugin template adapter is sent into its offline HTML. Native rebuild/device
acceptance remains pending with that editor owner.

## Lifecycle and ordering

The evaluator binds registration to computer+plugin identity and disposes all
registrations on setup failure, reload, disable/removal or disconnect through its
existing cleanup. Contribution ids are unique per kind and installation; a
collision rejects rather than replacing an entry. Order is ascending `order`
(default 0), plugin id and contribution id. Theme conflicts use that order with
the later value winning. Colors accept hex values and radii accept 0..32 only.

Each rendered entry has its own boundary. An exception quarantines that entry
until unload/reload and reports `CHORDS_EXTENSION_FAILED` without private error
text. Export exceptions/rejections use the same path; unrelated entries keep
working. Registration validation emits `CHORDS_EXTENSION_INVALID` or
`CHORDS_EXTENSION_COLLISION`; registration after unload emits
`CHORDS_EXTENSION_STOPPED`. The scoped hook outside a slot throws
`CHORDS_EXTENSION_UNAVAILABLE`. These are client diagnostics, not wire errors.

Theme overrides cover the shared Chords layout/text styles used by the landing,
workspace, navigation, settings, overview and document owners. Shared Amble controls,
separately styled nested panels and native offline editor HTML keep their own theme
owners. Removing the contribution restores the shared feature styles. The factory
remains inline in `StyleSheet.create` so the Unistyles compiler retains ordinary
theme dependency tracking.
