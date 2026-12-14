# Import memory and skills from another agent

Read-only scan of this account's Claude Code, Codex and Cursor folders, returned to the
requesting owner so the app can show a per-item plan before anything is written. The
adapted behaviour and its licence are recorded in
`legal/licenses/hermes-official-plugins-2fadff8-MIT.txt`.

`scan.ts` reads only known names: `CLAUDE.md`, `AGENTS.md`, `memories/*.md`, Cursor
`rules/**/*.md|.mdc`, and skill folders holding `SKILL.md`. It never accepts a path from
the wire and never reads `.credentials.json`, `auth.json`, `cli-config.json`, `.claude.json`,
MCP configuration, permission rules, history, projects or todos. Memory text that looks
like a credential is excluded and named in `skipped`.

The scan is bounded (200 entries per source, 400 in total, 20 skills per source, 40 in
total, 32 files and 512 KiB per skill, 128 KiB per file). Skill frontmatter must supply a
lowercase name and a description; text companions are included, non-text files are listed
as `omitted`. A skill that references an omitted script, carries credential-looking text or
would not pass the existing reviewed-import validation is marked with a `blockedReason` and
is not selectable.

`session.ts` answers `agent.setup.scan.request` only for an owner connection. The host
advertises `agentSetupImport`. The response is a plan, not a write: the app saves Memory
through the existing project brief owner and installs skills through the existing reviewed
setup-import owner, which own freshness, exclusivity and provenance.

Tests use temporary fixture trees (`scan.test.ts`), never the person's real folders.
