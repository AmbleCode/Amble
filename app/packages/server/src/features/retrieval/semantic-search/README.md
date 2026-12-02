# Semantic project search

The host composes `createSemanticSearchService({ cacheDir })` and its public tool
port. Project context → Semantic search owns explicit setup, indexing, cancellation
and disabling. `semantic_project_search` exposes only status and retrieval
to an authorized retained agent. A tool call cannot enable or configure indexing.

Search is off by default. Saving local endpoint/model setup clears the old index
and keeps it off. Only **Enable and index project** reads and embeds source.
There is no startup crawl, automatic model download, model process, watcher or
background poll. The local model server must already be installed and running.
Only numeric loopback HTTP endpoints (and `localhost`, normalized to 127.0.0.1)
at `/v1/embeddings` are supported. No ambient provider keys, account settings,
cookies or authentication headers are used. Redirects fail. A locally configured
server may itself forward requests; Amble cannot establish that server's policy.

The implementation uses the standard OpenAI-compatible embeddings request and
response format, supported by [Ollama's official compatibility documentation](https://github.com/ollama/ollama/blob/main/docs/api/openai-compatibility.mdx).
Meaning search ranks normalized vectors by cosine similarity. Hybrid search combines
cosine rank with identifier/path/text rank using the standard
[reciprocal rank fusion](https://www.elastic.co/docs/reference/elasticsearch/rest-apis/reciprocal-rank-fusion)
formula (constant 60), with Amble's explicit priority for exact identifiers and paths.
The arithmetic is implemented here; no search SDK or upstream source was copied.
Exact text mode performs lexical retrieval without embedding the query. It still
requires an explicitly enabled index, and initial indexing requires embeddings.
Hybrid never falls back to lexical results after an embedding failure. Scores are
relative relevance, not correctness or confidence. No Kilo source was copied, no orchestration
core was imported, and no dependency or native component was added. Existing
host Git execution supplies its maintained Git-ignore interpretation rather than
introducing a custom glob parser or crawler.

JS/TS boundaries reuse the already installed TypeScript parser in a static,
short-lived worker, following the code-intelligence worker pattern. Parsing only
the authorized snapshot does not read a tsconfig, resolve imports, execute source,
load project plugins or perform type/reference analysis. Functions, methods, arrows
and classes guide complete-line boundaries. Other languages use declaration/heading
line heuristics, not an AST claim. Long declarations overlap five lines; continuation
embeddings receive a declaration-name prefix (up to 100 characters), while citations
and displayed text retain complete source lines (line endings normalized to LF).
Each worker admits at
most 64 KiB, 20,000 visited nodes and 256 declarations, has a three-second deadline
and 96 MiB heap limit, and is terminated on completion, error or cancellation.

Source discovery requires a Git worktree and runs bounded, read-only `ls-files`
and `check-ignore --no-index` through the existing hardened Git process owner.
The existing filesystem gateway supplies bounded text snapshots/revisions, with
canonical source checks and fresh principal/project/path authority. Eligible text
formats follow the shared [Developer source allowlist](../../server/file-explorer/developer-source-policy.ts).
Private/hidden/generated directories, Git-ignored
paths, lock files and output artifacts are excluded. A root outside the retained
agent's approved checkout cannot be supplied by a tool argument. The authenticated
control route additionally owns Owner-only configuration/index/disable/cancel.

One run admits up to 256 files and 256 complete-line chunks, 64 KiB per file and
4 MiB source reads; a chunk is at most 40 lines and 3,000 characters. Oversized
individual lines are omitted. Work is sequential in batches of eight embeddings,
with a 120-second indexing deadline, 25-second retrieval deadline, 15-second provider request deadline and
bounded response bodies. At most two operations per host and one per checkout
run concurrently. Four checkout caches stay in memory. Cancellation and shutdown
abort owned work; disposal waits for operations and persistence to settle.

The host stores a versioned, validated cache per project/checkout in its private
semantic-search directory. It contains setup, enabled state, path, line ranges,
file revision and vectors, without source snippets or queries. Writes use a fresh
exclusive temporary file, restrictive creation mode and atomic rename; cache
reads reject linked, oversized or malformed files. A cache is bounded to 16 MiB.
Unchanged revisions with identical current chunk ranges reuse vectors during explicit
**Reindex changed files**. Changed/new files are embedded; deleted or excluded files
are removed. Old cache boundaries upgrade only on explicit reindexing, without a new
cache format. Model or endpoint
changes clear the index. Disabling removes persisted and in-memory vectors.
Regenerable source indexes are local to that host/checkout and are not synced.

Every retrieval refreshes Git inventory/ignores, authorization and source
revisions. Removed, changed, ignored or denied sources are dropped before ranking;
returned passages are read from current source and checked again before emission.
The selected-result `resolve` action requires exact indexed citations and current
revisions; it cannot be used as an arbitrary file reader. Revocation/cancellation
refuses outgoing data. Disabled, setup-required, unavailable, partial and failed
states are distinct. Updating source does not automatically re-embed it: explicit
reindexing is needed to restore coverage.

Hybrid and exact modes read at most 4 MiB of currently admitted source into an
ephemeral request map for lexical ranking. Text is never persisted. Exact paths,
declaration-name tokens and identifier tokens get priority; camel-case path/text
terms provide additional lexical matches. This is bounded code retrieval, not a
whole-project symbol graph. Ties use path and line order and do not depend on input
order. Exact text mode requires every query term within a passage/path (or a full
identifier/path match); Hybrid can use partial text evidence alongside semantic rank.
Mode-less requests preserve the previous semantic-only response shape.
Explicit modes and their optional retrieval/match metadata require the additive
`semanticSearchHybrid` host capability. Older peers keep their existing workflow;
the client refuses explicit modes before wire dispatch when it lacks that flag.

`assertResponseCurrent(access, result, signal)` is the narrow final-delivery port.
It rechecks current Git inventory, path authority and every citation revision,
then checks the originally retained principal/native-session authority after those
awaits. It performs no embeddings or index mutation, admits at most 30 citations,
shares the host's two-operation limit and has a 25-second cancellation deadline.
Owner and Developer delivery use the same retained response guard after queued
outbound authorization, then synchronously consume its original session/principal
scope at the actual send callback. A changed, revoked or abandoned response is suppressed;
replaying or cloning its transport object cannot borrow another reply's guard.

Feature tests use actual Git worktrees, a deterministic latent-vector fixture
(a synonym query with no literal overlap), and a real loopback HTTP embeddings
stub. They cover incremental reuse, persistence, source/path exclusions, traversal,
authorization, changed sources, provider failures, cancellation and late output.
The app feature's tests cover exact selected-result insertion and themed browser
fixtures. These do not establish installed-device or live-model acceptance.
