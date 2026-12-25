# Project tests

`index.ts` owns declared-test detection, terminal launch and optional result evidence.
The existing Tests action uses the same project-authorized host terminal controls.
`runProjectTests` remains available with its original `npm test` contract.

The evidence path launches a fixed Node wrapper around `npm test`. Exactly
declared `vitest run` and `playwright test` add their JSON reporters; other scripts
retain their arguments and report process exit status with unknown test counts.
Output stays in the terminal. Playwright flaky, malformed, zero and all-skipped
results cannot become passing checks; full output remains in the terminal.
Reporter receipts are untrusted bounded metadata, never authorization evidence.

The wrapper exclusively creates `.amble/review-evidence/<run-id>.json`, with a
32-artifact limit. The review UI reads and deletes completed receipts through the
existing authorized filesystem gateway. Forced stops without a receipt are unknown.
Incomplete or uncollected receipts can be inspected/removed with existing Files tools;
the feature never overwrites a pre-existing file. No credentials are retained.

Identity covers HEAD plus tracked and non-ignored files in the project directory:
at most 2,000 files, 4 MiB each and 32 MiB total, with symlinks rejected. Bounds,
missing Git HEAD or read errors produce unknown identity. Ignored files and external
dependencies are outside this identity. Before/after hashes detect changes during
execution; authorized diff observation invalidates later detected edits; the explicit
content recheck scans again. A matched identity is timestamped, not an atomic snapshot.

Device-local metadata is keyed by host, workspace directory and workspace ID. Old
run responses cannot update a replacement run. This latest/current-content record
is not persisted across app restarts. The separate bounded
[Saved test runs](../verification-runs/README.md) journal retains historical metadata
after current authorization; restored history never grants current freshness.
Review repair/export and verification evidence are described in the
[implementation record](../../../../../../docs/implementation/review-evidence-20261008.md).

If receipt storage is unavailable, at capacity or collides with an existing file,
`npm test` still runs. Review stays unavailable; artifact capture does not remove
the existing ability to run tests. Supported reporter requests with invalid or
missing JSON produce an unknown test outcome even when npm returns exit zero.

## Recorded selected checks

The optional selected-file launch is separate from ordinary Tests. It requires
plain `playwright test`, a project-local `@playwright/test` CLI, a safe relative
spec filename and the SHA of reviewed source. The fixed wrapper rechecks these,
invokes that CLI through Node with `shell: false`, uses an anchored escaped
absolute-file filter and `--no-deps`, and never falls back to a suite. Ordinary
Tests retain npm. Project config can still execute setup code. Receipts include
the selected relative path, not source/reporter messages; existing Review/history
own presentation. Source and checks remain pending validation. See
[Recorded app checks](../recorded-checks/README.md).
