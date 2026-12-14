# Import from another agent

One review surface, mounted in Project context → Memory. It asks the connected computer for
a read-only plan (`agent.setup.scan.request`), lets the person choose memory entries and
skills, then shows the exact bytes before a review switch enables the write.

Memory is saved through the existing project-brief repository (`load`/`save` with the
revision it read), as `convention` entries whose text keeps a provenance line such as
`Imported from Claude Code (CLAUDE.md)`. No Memory field or wire contract changes, and a
changed brief is a conflict, never an overwrite. The 40-entry Memory limit is respected:
entries that do not fit are shown and left out.

Skills are built as ordinary `SetupImportRequest` packages for the existing reviewed
`previewSetupImport`/`applySetupImport` owner, installing into `.agents/skills` and
`.claude/skills`. Destination conflicts block the apply until the person renames or
deselects the skill; guard findings need the same review switch. Existing skills are never
replaced.

`model.ts` owns scan, selection, plan, review and result state. A scan or selection change
invalidates any earlier plan. `section.tsx` builds the ports from the project client, the
project `cwd` and the host feature `agentSetupImport`; an older host shows an update hint.
Tests in `model.test.ts` use fake scan, Memory and import ports, so no real folders are
read and no project is written.
