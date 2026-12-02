# Dedicated Song research

`BotsResearchRunner.request` composes current Song knowledge/page authority,
the runtime's bounded operation lease, the registered read-only Parallel MCP
broker and `remote-models.completeSourceInference`. It does not create a provider,
credential store, tool-capable agent, scheduler or orchestration runtime.

An authenticated Owner requests setup metadata for one exact saved canonical
conversation. Setup lists configured, eligible independent research models and
registered Parallel server names. It invokes no search or model. Explicit Run
freezes the exact binding/page/knowledge/configuration revisions, separate
provider/model, one to three queries, up to five public URLs and memory opt-in.
Only those public inputs go to Parallel. Enabled memories go to the selected
research model only after explicit opt-in and current memory policy.

Every stage rechecks the current owner, exact host/workspace/specialist binding,
research permission, runtime lease and configuration generation. The native
source worker receives no advertised tools and retains its adapter-enforced
isolation and cleanup. The synchronous `current()`/signal/configuration fence
prevents late SDK dispatch after revocation during catalog/session admission.
Host composition must synchronously call `invalidateAgent` on page binding,
knowledge policy/cleanup and agent archive changes. Disposal aborts owned runs.

The model must return bounded JSON with a brief, citations and limitations.
Citation indices must both occur in the brief and name actual returned sources.
The brief and bounded sources are saved by the existing knowledge owner as an
explicit research capture. Model output is not an independent fact verification.
No sources or invalid citations produce no fabricated successful capture.

`FileBotsResearchAdmissions.reserve` durably reserves each UUID before external
work. A used ID cannot run again after process restart or an uncertain response.
Admission files contain only an opaque hash and a version marker. The private
metadata directory refuses symlinks/invalid paths and is bounded to 512 records
per owner; a full admission store reports `SONG_RESEARCH_LIMIT`, never silently
forgets replay history. No automatic retry/fallback or quota reset occurs.

Focused tests exercise actual search/extract-to-native-no-tool execution with a
mock canonical provider client, exact target/policy/configuration denial,
credential isolation, citation validation, persistent replay denial, cancellation,
and owner/pause/binding/configuration changes during held native admission.
Live paid/free search, installed provider credentials and inference are separate
acceptance and were not invoked by this work.
