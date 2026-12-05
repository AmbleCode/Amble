# Project AI documents

Public entry: `ProjectAiDocuments` from `index.ts`. Project settings composes it
below the project title, independently of the project configuration form. It
lists existing instructions, rules, skills and command documents, with relative
paths, filename/path filtering, explicit Refresh and Edit. Discovery never runs
an agent or claims that a provider loaded a file.

`discovery.ts` composes the existing migration-compatibility metadata inventory
and a bounded, case-insensitive Files filename search. The inventory retains
known local/ignored Claude/Codex/shared instruction files; filename search adds
nested AGENTS/CLAUDE/GEMINI documents, Copilot instructions, Cursor/Windsurf/Cline
rule files and documents in common agent folders. Nested search retains Files'
ignore/generated-directory/depth/deadline and result bounds. This is an inventory
of matching project documents, not a complete provider configuration resolver.
Partial and failed scans remain distinct from an empty result. Unsupported older
host search retains known findings and reports incomplete discovery. The scanner
rejects unsafe returned paths and never reads file contents.

`editor-sheet.tsx` composes the public `FilePane` owner, opens Source at line 1,
and supplies scoped pane/focus contexts. Its identity contains the selected host,
project and root; it creates no host workspace. Reads, subscriptions, autosave,
revision validation, source-size/platform gates, checkpoints, drafts and conflicts
remain with FilePane and the existing host filesystem gateway. Closing retains
the dirty-file guard and explicitly offers to keep a local draft before closing.
It flushes local draft persistence. A
storage failure keeps the editor open. Project/host changes unmount the scoped
owner; existing draft disposal/persistence remains responsible for recovery.
App-only access gains no new route or host capability.

`document-sheet.tsx` uses the shared adaptive sheet on web. The native sibling
uses the existing workspace file-sheet parked-close pattern: dragging, backdrop
and Back keep content mounted through the guard and restore the same editor when
cancelled. It owns native presentation, Back subscription and dismissal cleanup.
Native lifecycle tests cover cancellation, inactive Back and late completion;
physical-device acceptance remains separate.

The section owns no timers or polling. The app's public `useFetchQuery` adapter
manages request lifetime;
discovery checks current host/client, panel/app visibility and cancellation
between requests and before returning results. A project change remounts the
section, so search and a pending editor cannot cross scope. Hidden editors use
the existing retained-panel activity contract.

| Retained workflow                                                 | Entry / owner                                                                       | Verification                                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Project name/icon editing                                         | Existing title action / ProjectEditSheet                                            | Existing project-settings browser suite                                       |
| Worktree hooks, preview, scripts/catalog and metadata drafts/save | Existing settings form, unchanged                                                   | Existing project-settings browser suite; AI documents E2E keeps a setup draft |
| Files browsing/editing                                            | Existing Files surface and FilePane; AI documents adds a shortcut to the same owner | Discovery units, panel browser scope/guard cases; real-daemon E2E save/reopen |
| Revision conflicts, autosave, draft recovery and host grants      | Existing file editor/model/gateway                                                  | Existing editor/draft/conflict suites; no authority or wire changes           |

Validation attempts and acceptance limits are recorded in
`docs/implementation/project-ai-documents-20261017.md` and the running release
test ledger. Browser panel tests substitute the FilePane boundary to inspect
scope and close guards; the E2E spec exercises the actual editor and daemon.
