# Structured review

October 16, 2026 experiment, included in the combined `0.1.8-test` source
checkpoint. It is outside the public `0.1.7` release. Integrated checks, actual
desktop/compact reachability and installed acceptance remain pending.
See the [implementation](../../../../../../docs/implementation/paseo-fork-next-20261016.md)
and [validation record](../../../../../../docs/validation/paseo-fork-next-20261016/README.md).

`index.ts` exports the pure snapshot, suggestion, status and progress operations;
`ui/index.ts` exports `ReplacementSuggestionSheet` and `StructuredReviewProgress`.
The existing `review` draft store/editor and diff surfaces own composition,
persistence and sending. There is no second review store or file writer.

Replacement suggestions cover consecutive, already loaded new-side lines only,
up to 200 lines and 65,536 UTF-16 code units of replacement text. Empty replacement means deletion.
The saved artifact retains original lines and their SHA-256, host/project/workspace,
branch, comparison mode/base, snapshot revision and file revision. Missing host
binding is unavailable; changed binding or original content is stale. Stale artifacts
stay saved but cannot be exported as current suggestions. They are not silently
remapped to another line or revision.

`persistence.ts` supplies optional suggestion/progress schemas to the existing
review draft owner. Ordinary comments, old drafts, retained editor state and the
established send/acknowledgement flow remain. Suggestion export becomes a bounded
ordinary review comment with source/revision information and safe code fences,
retaining the existing attachment contract for old peers. No checkout edit, commit,
forge comment or suggestion application happens automatically.

Progress is an explicit whole-file mark for the exact scope/snapshot/file revision.
Opening or scrolling a file does not mark it reviewed. This slice does not import
Paseito's line-by-line navigation or fingerprint transfer across revisions.
The [host snapshot owner](../../../../server/src/features/review/review-snapshot/README.md)
qualifies the optional metadata; absence keeps ordinary diffs/comments usable.

Only newly added suggestion/progress contribution hunks were selected. Root legal
provenance retains the exact `NOTICE-PASEITO.md` and its historical licensing
disclosure; the earlier baseline is not imported by treating its new root as a
blanket license. Model/persistence and UI tests are local to this feature; final
checks and compact/desktop reachability remain recorded acceptance, not a doc claim.
