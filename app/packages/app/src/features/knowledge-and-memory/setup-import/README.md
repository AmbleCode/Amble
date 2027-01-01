# Reviewed setup import

Public entry: `index.ts`. Agent software's existing `SkillCatalogSection` mounts
`SetupImportHostSection` inside a collapsed settings disclosure below the skill
marketplace and above the catalog. Standalone `SetupImportSection` callers keep their
titled section. There is no onboarding or executable plugin installation flow.

A marketplace entry no longer seeds this drawer. `SkillMarketplaceDetail` builds the
same `openSetupImport` model and renders the skill description, project choice,
file preview and approval in place. Other owners may still pass a `seed`: draft
values such as a skill name, source and SKILL.md text. Seeding only fills the form.
It invalidates any earlier preview, keeps the selected project, and still requires
the person to choose a project, review every file and approve the import.

`useSetupImportHost` owns the host port, availability and project list for both
surfaces. The host section uses the selected computer's existing project directory,
optional `setupImport` feature and `daemon.manage` permission. It calls the
protocol/client `previewSetupImport` and `applySetupImport` methods. Host dispatch
re-resolves the registered project, and `orchestration-skills` owns the scoped
filesystem writes. Older hosts keep their existing catalog and editors; import
stays unavailable.

People choose files with the existing file picker or paste selected content.
SKILL.md companions retain their exact text and reviewed relative paths. The picker
supplies flat filenames; the companion JSON editor lets the person restore nested
paths before review.

One skill can also come as a `.zip` or `.skill` file, or (desktop and web) as a
folder, keeping its nested paths (`skill-bundle.ts`, `pick-skill-folder.ts`). The
behaviour follows CopilotKit/OpenBot's `skill-upload.tsx` (MIT); owner approved
2026-12-30. The archive is limited to 2 MiB, and its entries to the same 32 files,
128 KiB per file and 512 KiB in total, checked on declared sizes before inflating
and again after. Absolute, `..`, backslash and repeated paths are refused, as are
encrypted archives and binary files. Only files a computer adds itself
(`__MACOSX`, `.DS_Store`, `.git`) are skipped. The import name is taken from the
SKILL.md `name`, which the host requires it to match. Include LICENSE/NOTICE and every referenced text companion.
Scripts/hooks and credential patterns reject the whole package, rather than
silently dropping a companion. Provider-specific instruction destination and
skill namespace are explicit. Import does not prove an agent loaded the result,
but a completed skill import places the definition in the requested native roots.

A skill request may list several native roots in `targets`. The host writes the
same reviewed package to each one — `.agents/skills` for Codex and other
agentskills-compatible tools, `.claude/skills` for Claude Code — and writes every
`SKILL.md` last. The marketplace asks for both so one install serves either agent.
The generic drawer keeps its single destination. Hosts without the
`setupImportTargets` feature advertise no multi-root install, so the marketplace
install waits for an update instead of failing after review.

Preview shows every proposed file, generated provenance, current conflicting
content, destination and source. An explicit review switch permits import.
Existing content is never replaced: merge through the retained file/skill editor
or choose another namespace. Revision changes require another review. The host
writes companions/provenance before activating the definition; partial results
retain completed files and review/retry skips identical content.

MCP configuration reuses `mcp-servers/paste` validation. Environment/header values
are excluded before preview, with each exclusion visibly named. Credential URL
components, query/fragment values and known credential arguments are refused.
The complete accepted configuration is stored as an inert project reference with
provenance. Copy reviewed Tools configuration is available after storage; the
person uses the retained Tools & prompts → Paste configuration owner to
review, supply credentials and connect it. No registry, provider or plugin API
runs during setup import. Namespace prefixes reduce collisions; Tools retains
its existing name/replacement and native local-command trust behavior.

`model.ts` owns drafts, request generations, review and result state. Project,
connection/client changes and disposal invalidate late responses/approval while
retaining typed source content. One model is constructed per host form lifetime.
The native compact picker remains the existing SelectField sheet owner.

Tests and inspected browser captures are recorded in
`docs/implementation/setup-import-20261008.md`. Browser tests use the real theme,
controls, desktop picker and compact review form, with a fake host port. The
repository's Gorhom browser stub cannot render a native compact picker; installed
desktop/phone and actual provider first-use acceptance are separate checks.
