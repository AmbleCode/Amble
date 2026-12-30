# Worktree bootstrap

Public entry: `features/workspaces/worktree-bootstrap/index.ts` exposes
`prepareWorktreeBootstrap(options)`, `parseWorktreeIncludeEntries(content)` and
`readWorktreeBootstrapConfig(projectConfig)`. The caller supplies the primary checkout
and the newly created worktree **after** the existing creation authorization has
admitted the project. This feature makes no authorization or routing decision. The caller does
not run it for a worktree of an untrusted source: that checkout gets no local files or
shared directories.

The caller also supplies `assertCurrent()`, the originating project/session
current-authority fence. Bootstrap calls it after every awaited read and immediately
before every destination mkdir, copy, link or rollback decision. A rejection aborts
bootstrap immediately and is rethrown as the fence's own error; it is never downgraded
to `bootstrap_failed`. This prevents preparation from continuing after the workspace
was archived or a session was revoked, while still allowing the coordinator's create
path to clean up the partial worktree.

The module copies repo-root `.worktreeinclude` paths into a new worktree and shares or
copies the reviewed `worktree.sharedDirectories` dependency/cache directories. It is
declarative preparation, not a second worktree lifecycle: creation, locking, metadata,
setup/teardown commands and cleanup stay with `utils/worktree.ts` and its existing
callers.

## Conventions

### `.worktreeinclude` (copies)

A regular UTF-8 file at the repository root, one repo-relative path per line. Blank
lines and `#` comments are ignored. Copying is opt-in per declared path: listing `.env`
is the explicit choice to copy that file; the file is not copied implicitly. Contents
are never logged or returned in the report.

```text
# local configuration and editor state
.env
.env.local
.vscode
```

Accepted today:

- literal files and directories, anchored at the repository root (`./` and trailing `/`
  are normalized; `\` is normalized to `/`);
- duplicates collapse to the first occurrence.

Rejected with an explicit reason:

| Input                                                              | Reason             |
| ------------------------------------------------------------------ | ------------------ |
| `/etc/passwd`, `C:\Windows\win.ini`, `\\server\share`              | `unsafe_path`      |
| `../../secret`, `a/../../b`, empty or `.` segments                 | `unsafe_path`      |
| any `.git` segment, including nested ones discovered while walking | `unsafe_path`      |
| `*`, `?`, `[...]`, `{...}`, leading `!`                            | `unsupported_glob` |

Only paths that exist in the primary checkout **and** are gitignored are copied.
Tracked files are already checkout material and copying them would create spurious
diffs; untracked-but-unignored files are not copied for the same reason. Both are
reported (`tracked_source`, `not_ignored`). A missing listed path is reported as
`missing_source` and does not fail creation.

### `worktree.sharedDirectories` (shares)

Reviewed project configuration, read from the existing `amble.json`/`paseo.json`:

```json
{
  "worktree": {
    "sharedDirectories": ["node_modules", ".pnpm-store", "packages/app/.cache"],
    "sharedDirectoryMode": "link"
  }
}
```

- Entries are literal repo-relative directories, using the same path rules as
  `.worktreeinclude`.
- Only existing directories that are gitignored are shared. Tracked or unignored
  directories are refused (`tracked_source`, `not_ignored`).
- `sharedDirectoryMode` is `"link"` by default. A link is a directory symlink on
  POSIX and a junction on Windows, so a normal Windows install needs no developer mode.
- `"copy"` is an explicit alternative for volumes or platforms where a link cannot be
  created. It is slower and duplicates disk; it is never selected implicitly. A copied
  tree must not contain directory links; those entries are reported as
  `unsupported_type` rather than followed or silently flattened.
- If link creation is refused (for example `EPERM` or a cross-volume junction), the
  entry is reported as `link_failed` and **no copy is made**. Sharing and copying have
  different semantics for mutable dependency state; the person can choose `"copy"`
  deliberately.

`sharedDirectories` is capped at 100 entries, `.worktreeinclude` at 1000 entries and
256 KiB, and one copied tree at 50,000 entries. Exceeding a bound produces a warning
and skips the excess; it does not fail creation.

## Report

`prepareWorktreeBootstrap` returns a `WorktreeBootstrapReport`:

```ts
{
  includeFile: { present, declaredEntries },
  entries: [{
    path,                  // repo-relative, forward slashes
    operation: "copy" | "share",
    status: "copied" | "linked" | "skipped" | "failed",
    reason?, kind?, mode?
  }],
  warnings: [{ code, path?, message }],
  counts: { copied, linked, skipped, failed }
}
```

Every refusal is a `skipped` entry with a `WorktreeBootstrapSkipReason`; a real
copy failure is `failed` with `copy_failed`. `prepareWorktreeBootstrap` does not throw
for missing sources, unsafe paths, refused links or per-entry copy failures. If Git
state cannot be read at all, it returns one `bootstrap_failed` warning and applies
nothing, so the worktree remains usable. The one exception is a rejected
`assertCurrent` fence, which aborts and rethrows as described above.

The report is safe to pass to the host or surface in setup progress: it contains
accepted repo-relative paths, bounded echoes of rejected configuration lines and
reason codes. It never contains file contents, credentials or a machine-discovered
absolute source path.

## Safety properties

- A current-authority fence is checked after awaited reads and immediately before
  every filesystem mutation. Revocation or archive aborts the remaining work and
  propagates the fence error instead of becoming a warning.
- Absolute paths, parent traversal, unsupported globs and git metadata are rejected
  before any filesystem write.
- A source link is followed only when its real target stays inside the primary
  checkout. A directory link nested inside an included directory rejects the whole
  entry, so a partial tree is never left behind.
- Destination parents must be real directories inside the worktree. Existing links,
  files and non-directories are reported as `unsafe_destination_ancestor`.
- Nothing is overwritten. File copies use exclusive creation, directories are created
  only after the destination is proven absent, and any pre-existing destination is
  reported as `destination_exists`. Stale copies from a previous attempt are retained.
- A failed directory copy removes only the destination that call created; the next
  entry still runs.
- Shared links are removed with the worktree directory itself; the source directory
  is never touched. Teardown and archive keep their existing owners and guards.

## Retention map

| Existing behavior                                       | Owner                                                                                                      | Change                                                                        |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Worktree creation, naming, collision suffix, metadata   | `utils/worktree.ts`                                                                                        | Unchanged; bootstrap is called after config seeding and before setup commands |
| Source-checkout environment for setup/teardown/services | `utils/worktree.ts` (`SOURCE_CHECKOUT_PATH`, `ROOT_PATH`, `WORKTREE_PATH`, `BRANCH_NAME`, `WORKTREE_PORT`) | Unchanged                                                                     |
| Setup/teardown commands and failure cleanup             | `runWorktreeSetupCommands`, `runWorktreeTeardownCommands`                                                  | Unchanged order and errors; copy/share always precedes setup                  |
| Creation authorization, project filesystem gateway      | `createWorktreeCore` and its session callers                                                               | Unchanged; this module only receives an already authorized pair               |
| Project config read/edit and revisions                  | `paseo-config-schema.ts`, `paseo-config-file.ts`                                                           | Additive optional fields; existing fields and parse fallbacks retained        |
| Archive, teardown, orphan cleanup                       | `deletePaseoWorktree`                                                                                      | Unchanged                                                                     |

## Upstream provenance

Includes MIT-licensed work, Copyright (c) 2026 Lovecast Inc.:

- `src/main/git/worktree-include-file.ts`: `.worktreeinclude` convention, literal-only
  subset, ignored-only contract, path normalization and bounds. Amble reimplemented the
  parsing and resolution in `include-file.ts`/`paths.ts`/`git-paths.ts` with typed
  rejection reasons instead of console warnings.
- `src/main/git/worktree-shared-directories.ts`: `sharedDirectories` convention, existing
  directory + gitignored-only contract, and the rule that a link must not be confused
  with a copy. Amble reads the list from its existing project config, uses junction on
  Windows, and adds explicit link-failure reporting and optional copy mode.

The
repository's central legal notices cover the MIT attribution; this feature does not
hand-edit generated notice output.

## Tests

`worktree-bootstrap.test.ts` uses real temporary Git repositories and worktrees. It
covers accepted/rejected declarations, ignored vs tracked vs missing vs unignored
sources, stale destinations, destination-ancestor refusal, nested and top-level
symlink escapes, simulated Windows link refusal, partial-copy rollback, link vs copy
semantics, configuration validation, and current-authority revocation before and
during a run.

Focused command (requires the team's machine-wide lock before running):

```text
pnpm --dir app/packages/server exec vitest run --config src/features/workspaces/worktree-bootstrap/vitest.config.ts --maxWorkers=1
```

Status: authored but **unvalidated**; see
`output/orca-integration-20261020/worktree-bootstrap/`.
