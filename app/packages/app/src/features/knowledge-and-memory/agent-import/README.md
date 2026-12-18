# Import skills from another agent

One review surface, mounted in Project context → Memory. It asks the connected computer for
a read-only plan (`agent.setup.scan.request`), lets the person choose skills, then shows the
exact bytes before a review switch enables the write.

Only skills are offered. The scan reads no memory, guidance or rules file, and the plan
carries no memory field.

Skills are built as ordinary `SetupImportRequest` packages for the existing reviewed
`previewSetupImport`/`applySetupImport` owner, installing into `.agents/skills` and
`.claude/skills`. Destination conflicts block the apply until the person renames or
deselects the skill; guard findings need the same review switch. Existing skills are never
replaced.

`model.ts` owns scan, selection, plan, review and result state. A scan or selection change
invalidates any earlier plan. `section.tsx` builds the ports from the project client and the
host feature `agentSetupImport`; an older host shows an update hint. Tests in `model.test.ts`
use fake scan and import ports, so no real folders are read and no project is written.
