# Review comparison ref resolver

`resolveReviewComparisonBase(cwd, ref, run)` returns the exact canonical ref and a
verified SHA-1/SHA-256 commit OID. It accepts the existing bounded Git runner through
a structural injected port and performs only `rev-parse --verify --end-of-options`.
Invalid, missing, noncommit or truncated results fail with a fixed diagnostic and
`ReviewComparisonBaseError.code = NOT_ALLOWED`; private Git diagnostics are not
returned to clients.

The existing checkout/session owner supplies project authority, lifecycle and
revocation. This helper grants no access, changes no branch/worktree metadata and
does not replace the operation-base resolver. The integration owner composes it
only for explicit read-only comparison overrides in diff and commit-list reads.

Tests are authored in `index.test.ts`. They have not been executed; all validation
and actual-host acceptance remain pending admission in the shared release ledger.
