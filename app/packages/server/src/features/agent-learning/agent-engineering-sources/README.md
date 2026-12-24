# Agent engineering source adapters

`index.ts` exports `createAgentEngineeringSources`. The session injects the existing
skills controller, registered-project resolver, current catalog permission and
its existing source-read policy. The returned metadata/readSelected/search/validate
ports compose the task context and retrieval services. No store, writer, inference
process, index, trust decision or orchestration owner is constructed.

Skills metadata comes from the current catalog for computer and selected project
only. Stable prefixed IDs keep same-named computer/project packages distinct.
Selected reads decode only those IDs and resolve only the selected definition,
binding its actual content revision. The existing catalog internally reads skill
definitions to construct its metadata; the adapter adds no second full-body pass.
Catalog methods require current `daemon.manage` before and after reads. Relative
companion references remain unavailable because the existing catalog exposes
companion names rather than their authorized/versioned contents. Open Skills to
review the original package; a definition alone never establishes companion loading.

Lexical discovery uses the existing bounded `searchWorkspaceFiles` and current
source policy, then obtains actual line/revision snapshots from the filesystem
gateway. Knowledge uses the canonical shared Memory brief contract and existing
scope preference. Off, unreadable settings and conversation blocks deny retrieval;
only explicitly selected documents are read. Repository scope currently requires
a canonical repository owner and reports unavailable rather than substituting a
worktree selection. Developer `.amble` denial is retained without a fallback.

An optional existing semantic service supplies search/resolve and its response
guard. Missing/disabled indexing is unavailable; this feature never configures or
enables it. Final validate rereads exact paths, lines and revisions, rechecks
current Knowledge selection/recall, resolves semantic citations through their
original owner, then checks the retained principal again. Parent Session owns the
final synchronous outgoing guard and shutdown.

Tests use actual temporary project files, the real public skills catalog and
filesystem/search owners. They cover namespace collisions, selected reads,
changed definitions/citations, missing companions, current grants, Memory blocks
and unavailable repository scope. They establish source behavior only.
