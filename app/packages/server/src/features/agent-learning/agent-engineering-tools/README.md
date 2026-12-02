# Delegated worker context tools

Bootstrap creates `createAgentEngineeringToolService({resolveAccess,sources})`
using the current retained-agent authority resolver and real source adapter ports.
It passes that service to `registerAgentEngineeringToolsInScope(scope,service,
registerTool)` in the existing native tool catalog, and disposes it at shutdown.
Missing ports, voice-only and non-agent catalogs stay absent. Schema-only catalogs
can inspect definitions but cannot execute without a retained caller.

`task_context` offers prepare/use. `worker_retrieval` offers start/round/finish.
The assignment packet carries the actual objective, owned area, known relative
files, relevant decisions and required evidence. Roots, project/agent IDs, grants,
review, configuration, evaluation and writes are never tool inputs. The existing
native provider/tool permission owner remains authoritative.

The adapter reuses the same `agent-engineering-session` composition of context,
retrieval and source owners. Each call resolves the current caller; the service
binds its registered scope internally, passes cancellation and revalidates exact
source citations through the existing async outgoing gate. It retains an exact
result/payload/current-authority/cancellation guard through the existing native
tool output owner, which may check the same reply repeatedly. No polling, writer,
extra agent, orchestrator, index, provider launch or permission fallback is added.

Three retrieval rounds, 30 complete passages and 24 KiB results retain the same
feature limits. Disabled semantic search remains a missing dependency. Finish
records the worker's exact unresolved dependencies; reaching a bound never marks
the assignment complete. Tool results are reference data, never independent
verification, native-history restoration or executable trust.

Behavioral/denial tests exercise actual scoped feature service calls, exact
citations, caller mismatch, forbidden inputs, unavailable search, cancellation,
source revisions, result mutation, revocation, repeatable guards and disposal.
Parent bootstrap/catalog wiring and native transport acceptance remain separate.
