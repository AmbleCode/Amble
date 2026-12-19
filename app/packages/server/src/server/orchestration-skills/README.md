# Skills catalog

`index.ts` is the host-side entry point for bundled Amble skills, user-owned computer
skills, and project skills. The existing installation controller remains the only
writer for Amble-managed copies. The catalog reads `SKILL.md` only from the known
computer roots and from `.agents/skills`, `.claude/skills`, and `.codex/skills` under
active projects in `ProjectRegistry`, including `.github/skills` for project Copilot packages. It does not accept a client-supplied path or
scan arbitrary directories.

The shipped skill library (`app/skill-library/`, catalogued in `index.json`) is a
separate, off-by-default set of ready-made skills. `listLibrarySkills`,
`readLibrarySkill`, `installLibrarySkill`, `installAllLibrarySkills` and
`removeLibrarySkill` install managed copies into the same agent folders; a folder
Amble did not write is a conflict and is left untouched. Library skills are never
part of the orchestration `all` selection. `skillLibrary` advertises the library
catalog and install RPCs, whose library list uses `includeLibrary`.

Catalog RPCs require `daemon.manage` in both directions. The opt-in
`includeProjectSkills` request and `projectSkillCatalog` host feature keep older
clients on the computer-wide response. Every project edit resolves the project ID
again, then checks its skill root through the project filesystem gateway. Symlinked
skill roots, skill folders, and `SKILL.md` files are rejected. Edits require the
exact content revision; removal deletes only `SKILL.md`, leaving companion files.
Bundled and Amble-managed copies cannot be edited through this catalog.

`createSetupImportService` is the reviewed project import owner. Its injected project
resolver and authorization callback must recheck the live session/registered project;
`daemon.manage` remains required in dispatch and response authorization. The optional
`setupImport` capability adds a workflow without changing existing catalog RPCs.
It accepts bounded SKILL.md/text companions, native instruction files, and inert MCP
references. Paths, credential patterns, executable/hook content, symlinks and hardlinks
are rejected. Existing content is never replaced. Review binds the complete proposal
and existing content to a SHA-256 revision; identical files dedupe. The existing file
gateway creates directories and performs exclusive revision-guarded imports. Companion
and provenance writes precede the definition; partial results expose failed paths and
retry skips identical copies. Imported packages receive no executable trust and are
not evidence of runtime loading. MCP references do not write the tool registry.

Bundled product skills use `amble`, `amble-advisor`, `amble-committee`,
`amble-handoff`, `amble-help` and `amble-plugin` as folder and frontmatter names.
The selection owner accepts their former `paseo` names so existing preferences
and older-client save requests retain the same selected workflows. Startup and
explicit refresh move selected, unchanged managed copies to the current names
before normal sync. Companion files move with them. A missing ownership manifest,
edited managed file, symlink, or existing destination leaves the old directory
intact; removal still needs the existing explicit confirmation. Ownership markers
and runtime API identifiers retain their compatibility names. See
[branding evidence](../../../../../../docs/implementation/amble-skill-names-20260930.md).
