# Git history skills

`index.ts` exports a bounded, transport-neutral service that turns an explicitly
selected commit range into editable, source-linked skill proposals and an explicit
reviewed create through the existing project skill import owner.

## Retained owners

- Existing authorized Git reads remain the only source of commits, files and refs.
  The service never runs Git, resolves a path or accepts a client path.
- Existing `OrchestrationSkills.readCatalog` remains the project skill catalog owner.
  It is read only here, to refuse an existing target.
- Existing reviewed `SetupImportService` remains the only writer. It keeps its
  text-only admission, credential checks, provenance, exclusive create and
  revision guard. This feature never calls catalog save/remove and never overwrites.
- Existing project registry/grant and workspace owners supply the access object.
  `agentId` and a selected conversation are deliberately absent.

## Public API

```ts
const service = new GitHistorySkillsService(ports);
await service.execute(access, { action: "analyze", range: { base, head, maxCommits } });
await service.execute(access, {
  action: "preview",
  range,
  proposal, // editable name/title/description/content; identity fields are checked
  target, // "agents" | "claude" | "codex" | "github"
});
await service.execute(access, {
  action: "submit",
  range,
  proposal,
  target,
  expectedSourceRevision,
  expectedImportRevision,
  confirm: true,
});
await service.assertResponseCurrent(access, retainedReadResult);
```

`access` is
`{ projectId, workspaceId, root, projectRoot, signal?, current(), authorize(write?) }`.
`root` is the current authorized workspace/worktree checkout used for analysis.
`projectRoot` is the current registered project root used as the catalog/import
destination; a legitimate worktree normally differs from it. Both are host
injected, never wire input, and the adapter validates `projectRoot` against the
freshly resolved project. `current()` must reflect both captured identities plus
the grant. `authorize(true)` is required before the single import write. A preview
and a submitted result name the `projectId` whose destination was reviewed.

`ports` are:

- `readRange(access, { base, head, maxCommits, maxFilesPerCommit })` -> bounded
  commit summaries and per-commit changed files. The adapter must resolve refs
  with the existing Git owner and authorize each path.
- `readSkill(access, { target, namespace })` -> `{ revision } | null`.
- `previewImport(access, request)` / `importSkill(access, request, expectedRevision)`
  -> the existing setup-import owner's preview/apply.

`createGitHistorySkillsFromOwners` composes the catalog and import owners. It
requires an absolute analysis root and rechecks the resolved project's
`projectId`/`rootPath` against the host-injected `projectRoot` before every
catalog read or import preview/write. It never equates the worktree with the
project root and never falls back to a different store.
`createGitHistoryRangeReader` composes two narrow existing Git read methods
(`listCommits`, `listCommitFiles`) and rechecks all returned bounds.

## Behavior and limits

- At most 200 commits, 40 files per commit, 2,000 admitted files, 5 proposals,
  12 evidence rows per proposal and 32 KiB of proposal content.
- Refs are bounded metadata. The Git owner still resolves them with its own
  `--end-of-options` handling; no user value is interpolated into a shell.
- Sensitive, dependency, generated and binary paths are excluded from evidence.
  Sensitive values, ANSI/control bytes, HTML comments and common prompt-injection
  directives are redacted or neutralized. Every evidence row is labelled
  `untrusted: true`, and proposal content states that repository text is data.
- A proposal's `basis` is `measured-frequency`. Frequency is not correctness and
  no proposal claims that a convention is current or desirable.
- Preview re-reads the range and refuses `SOURCE_STALE`. Submit additionally
  requires the exact preview revision and source revision, then creates a new
  skill only. Any existing target or file conflict fails with
  `GIT_HISTORY_SKILLS_OVERWRITE_CONFLICT`.
- Cancellation and authority are checked before and after each awaited owner call.
  A write is never started after cancellation.
- `assertResponseCurrent` re-reads the range for retained analysis/preview results.
  A submitted result is a mutation receipt; the host session owns replay and
  atomic-consumption checks.

Error codes are `GIT_HISTORY_SKILLS_*`: `DENIED`, `CANCELED`, `INVALID`,
`INVALID_RANGE`, `INVALID_PROPOSAL`, `RANGE_TOO_LARGE`, `SOURCE_UNAVAILABLE`,
`SOURCE_INVALID`, `SOURCE_STALE`, `PROJECT_MISMATCH`, `OVERWRITE_CONFLICT`,
`REVIEW_STALE`, `UNSAFE_CONTENT`, `IMPORT_UNAVAILABLE`, `UNAVAILABLE`.

The ECC `skill-create` command is inspiration for the workflow shape only. It is
not evidence that any enforcement, sandbox or review exists there or here.
