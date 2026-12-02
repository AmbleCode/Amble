# Review snapshot qualification

October 16, 2026 experiment, included in the combined `0.1.8-test` source
checkpoint. It is outside the public `0.1.7` release. Integrated qualification,
authorization and previous-peer acceptance remain pending.
See the [implementation](../../../../../../docs/implementation/paseo-fork-next-20261016.md)
and [validation record](../../../../../../docs/validation/paseo-fork-next-20261016/README.md).

`index.ts` exports `readReviewHead`, `readReviewComparisonIdentity` and
`qualifyReviewSnapshot`. The existing checkout Git/diff owners inject bounded
read-only Git operations. This feature owns no repository manager, subprocess
lifecycle, permission grant or mutation operation.

Qualification requires complete, unfiltered, valid structured files; branch/HEAD
and resolved comparison identities must agree before/after the read, and a second
raw diff must exactly match the rendered snapshot. Truncated reads, malformed IDs,
changed refs/HEAD, changed raw content or incomplete files omit qualification.
Ordinary diffs remain available without claiming a stable review binding.

Qualified files gain optional SHA-256 `contentRevision`; optional `reviewContext`
contains branch and snapshot revision. These are comparison/diff identities, not
full-file Git blob IDs or evidence of unchanged content outside the returned diff.
The [app structured-review owner](../../../../app/src/features/review/structured-review/README.md)
uses them with original-line hashes to reject stale suggestion export and progress.
Existing checkout authorization remains ahead of these reads and outgoing data.

`index.test.ts` covers qualification cases. There is no automatic file edit,
commit, review publication or revision remapping; mixed-release artifact acceptance
retains the release owner's separate gate.
