# Project design guidance

Put `Design.md` in the agent's working directory. Session preparation includes it in the
runtime configuration alongside the agent's existing instructions. Delivery depends on
the provider adapter; preparing the configuration alone does not prove it reaches the
provider. It is not copied into saved agent settings, so session reload uses the current
document without accumulating old versions. Host instructions remain separate.

Managed session preparation also supplies a persistent Amble product-name rule in
the runtime-only host instruction field, even without host instructions or a
`Design.md`. Narration uses Amble when compatible tool/skill aliases retain older
names; executable identifiers and upstream attribution stay exact. Create/reload
tests cover empty-host preparation, preservation of user and host instructions,
provider identity and non-persistence. The bundled Amble skill and repository agent
guidance carry the same rule. Installing this source does not refresh live skill
homes or rewrite existing conversations.

Session preparation also composes the runtime-only
[Amble capability map](../agent-capabilities/README.md), so ordinary requests can
find existing tool and UI workflows without an installed product skill. The
provider delivery and compaction limitations below apply to that guidance too.

The document is guidance, not executable code or authorization. Host permissions, lint,
types and tests still enforce their own rules. Parent directories are not searched;
worktrees need their own document. Files must be UTF-8, at most 64 KiB, and resolve inside
the selected directory. Missing or empty documents leave the prompt unchanged; invalid
documents fail preparation instead of silently dropping the rules.

`readProjectDesign(directory)` performs no content scan (the content-safety scanner was removed
2026-11-17); the document is trust-neutral guidance and the containment, UTF-8, size and host
permission gates above still apply.

`design-document.ts` is the feature's public entry, following the no-barrel convention.
The agent lifecycle owns invocation. The filesystem tests and focused `agent-manager`
test prove loading, bounds, runtime-only injection and refresh on reload using the existing
provider test adapter. They do not prove live-provider compliance or reinjection after
provider-internal context compaction. Those remain required before claiming the full
design-document workflow complete. No editor or new settings screen is included here.

The Codex adapter's existing `turn/start` request resends configured developer instructions.
A focused adapter test emits a compaction event, completes the turn, then verifies both
project guidance and host instructions in the next turn's request. It uses the existing
fake app-server transport, not a live model. No extra prompt injection is needed for this
next-turn path. Compaction followed by more model work inside the same turn still needs
verification, as do the other providers. Editing the document during an active session
does not refresh its configured guidance until session preparation runs again.

Generic ACP does not send prepared project or host instructions in session
creation, loading or prompt requests. The pinned ACP SDK 0.17.1 supplies user
content in `PromptRequest`, not a standard system-instruction field. Managed
Copilot root sessions can instead configure the native custom-instruction
directory through [provider instruction delivery](../provider-instruction-delivery/README.md).
That file channel refuses prepared text containing raw `@` rather than interpreting
native import syntax, and custom replacement/disabled-instruction launches remain
unsupported. Configured files do not prove native consumption, child inheritance
or same-turn compaction retention. Plugin session configuration likewise proves
only that boundary; arbitrary metadata or user-content prepending does not
establish system-instruction semantics. See the
[provider contract](../../../../../../../plans/v1-release-completion/contracts/provider-matrix.md)
for the per-provider evidence matrix.
