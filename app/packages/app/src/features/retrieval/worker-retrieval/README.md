# Worker retrieval panel

Project context composes `WorkerRetrieval({scope,client,active,onUse})` through
`index.ts`. The typed client uses the host's start/round/finish service. The panel
retains the assignment and query, allows narrower subsequent queries without
repeating previous searches, and names remaining evidence at the bounded limit.
Semantic selection requests an already-enabled search; it cannot enable indexing.

Add selected evidence to request calls finish to revalidate exact source citations,
then sends reference text through the existing unsent `onUse` owner. Passage
selection is explicit, and unresolved dependencies travel with it. Search results
never become task success or independent verification. Client/visibility changes
invalidate late replies while retaining the assignment draft. Scope keys prevent
another project, workspace or agent from receiving it. No timers or agent starts.

Retention: source and grant authority stays in host search, Knowledge selection in
Memory, semantic setup in Semantic search, delegation in Multitask, and drafts in
the existing composer. Unsupported old hosts keep ordinary retrieval tools and
show unavailable here.
