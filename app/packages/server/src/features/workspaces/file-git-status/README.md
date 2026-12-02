# Demanded Files Git metadata

`index.ts` exposes `readFileGitStatus(cwd, run)` and
`createFileGitStatusSource({ read, watch })`. The caller admits the cwd and source,
injects its existing authorized Git runner and shared working-tree watcher, and
rechecks authorization before each outgoing delivery. This helper creates no
filesystem watcher, raw path authority, credential owner or polling loop.

The reader issues fixed read-only `rev-parse --show-prefix` and
`status --porcelain=v1 -z --untracked-files=all -- .` commands. The prefix is
needed because porcelain paths remain repository-relative in subdirectories.
It strips that exact prefix, omits outside-root rename sources, preserves POSIX
literal backslashes and all unmerged statuses, and applies both command-output
and serialized-snapshot bounds. Truncated/oversized inventories are limited;
malformed/failing reads are unavailable. Raw errors are never returned.

The source sets up the injected watcher before bootstrap, coalesces concurrent
consumers and read flights per cwd, debounces changes and stops demand when its
last consumer leaves. Late bootstrap/read results cannot deliver after disposal.
`subscribe` returns the initial snapshot; its listener receives later snapshots.
`refresh` also supports a coalesced one-shot read without opening a watch.
Source-scoped subscription/permission/revocation and stream admission remain in
the existing session owner, not this cache.

`read.test.ts` and `source.test.ts` are authored but unexecuted pending finite
validation admission. Parent-owned host denial tests must exercise app-only,
unapproved projects, cwd guessing, source/path restrictions, revocation during
read and outgoing delivery, and independent linked-worktree scopes. Source
tests do not establish installed/paired-client compatibility or release readiness.
