# Read-only comparison base

Source implementation, October 16, 2026. Validation is pending admission; no test,
type, browser, installed-device or release acceptance is claimed.

`index.ts` exports the selector, scoped preference hook and pure identity helpers.
Changes composes them through `git/use-working-diff.ts` and `git/diff-pane.tsx`.
The selector uses the existing `workspaceGitToolsRefsDetails` SDK read with explicit
paging. It creates no workspace, Git executor, polling loop or workbench. Hidden,
disconnected or unauthorized views retire their pending query responses. Search
covers loaded pages; mixed reference observations cannot supply selectable rows.

Device-local storage remembers exact canonical branch refs per host, repository,
worktree path and optional workspace ID. Windows drive separators normalize for
identity; path case and POSIX literal backslashes remain distinct. Creating the
store performs no I/O. Explicit choices/reset win over late hydration, and writes
are serialized. Storage failures keep the current choice visible with feedback.

Null selects the recorded/default workspace base. A saved ref is sent only as the
optional `comparisonBaseRef` of a base-mode read behind `checkoutComparisonBase`.
Uncommitted omits that field and keeps its existing draft identity. Old hosts
receive no override; a saved unsupported choice remains unavailable until reset.
Missing refs produce a terminal host error without substituting default results.
The default query-key shapes remain unchanged; explicit overrides add the
`comparisonBase`, full-ref suffix before any optional query-scope suffix.

The host helper at `server/src/features/review/review-base/index.ts` accepts an injected
bounded read-only runner and returns `{ ref, oid }`. It shares the protocol ref
grammar, requires a local/remote namespace, and resolves a commit with argv and
`--end-of-options`. Project authorization and outgoing revocation remain with the
existing session owner. The integration owner retains all wire, SDK, subscription,
host cache/service and runtime composition.

| Existing behavior                                | Retained owner / additive change                                                     | Evidence source (not executed)                     |
| ------------------------------------------------ | ------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Uncommitted/Base and dirty transitions           | Existing `working-diff-comparison`                                                   | Working-diff adapter tests                         |
| Files, collapse state, layout and pane placement | Existing Changes pane; no diff remount key                                           | Actual-app spec                                    |
| Comments and unsent drafts                       | Existing review store keyed by effective base; A→B→A restores A                      | Working-diff and actual-app tests                  |
| Suggestions and reviewed-file marks              | Existing structured snapshot/progress owner                                          | Cached-query lifecycle tests; existing stale tests |
| Review attachment/acknowledgement                | Existing serializer with actual base; unavailable override cannot publish attachment | Working-diff tests                                 |
| Changes commit rail                              | Existing commit query with optional display-only base                                | Query-key and rail tests                           |
| Repository History/commit detail                 | Existing default queries unchanged                                                   | Existing feature suites retained                   |
| Merge, PR, update, push, branch switching        | Recorded operation base and existing mutation guards unchanged                       | Parent-owned host denial/retention tests pending   |

Current snapshot authority requires `isFetchedAfterMount`; the router separately
clears cached review context for a new subscription while retaining files and
drafts. Cached files cannot grant fresh structured-review completion on A→B→A.

`text.ts` is the typed English resource proposal for the integration owner's
`workspace.git.reviewBase` resources. Global i18n, ledger, provenance and migration
records remain parent-owned. No external source or dependency was imported.

Before handoff qualification: run local model/store/query/adapter/renderer tests,
host resolver and existing host/session denial/cache tests, shared types and
architecture checks. Run `changes-review-base.spec.ts` only in the admitted
isolated source preview with reference and comparison capabilities enabled.
Inspect desktop/compact light/dark, long refs, empty/error/offline states and
selection/draft return. Installed/device and mixed-release artifact acceptance
remain separate release-owner gates.
