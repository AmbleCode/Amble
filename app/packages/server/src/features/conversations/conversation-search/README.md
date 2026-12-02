# Conversation search

October 16, 2026 isolated experiment; excluded from the current build and release.
The [implementation record](../../../../../../docs/implementation/paseo-fork-next-20261016.md)
and [validation record](../../../../../../docs/validation/paseo-fork-next-20261016/README.md)
own source rights, current-input evidence and remaining acceptance.

`index.ts` exports `createConversationSearch` and its options/coverage types.
`internals.ts` matches existing fuzzy metadata alongside direct query-token
matches in authorized **user and assistant text only**. It reads the existing
disposable agent-history cache; it starts no provider, opens no provider home,
maintains no separate index and does not search hidden reasoning or tool traces.

Content matches now also carry the canonical cached row timestamp and sequence
for agent-facing citations. The optional [agent-memory](../agent-memory/README.md)
FTS5 projection is a separate explicitly enabled host owner; this cache path
continues to report partial/unavailable coverage.

The caller injects cache access, current record/project resolution, authorization,
activity and cancellation. Authorization and cache identity are checked around
awaits, across all candidates and again before result delivery by Session. A revoked,
deleted, moved or changed agent cannot retain an excerpt from an earlier read.
Metadata matches can remain when their content binding becomes unavailable.

Content work is limited to 16 cache reads, 2,000 rows, 2 MiB of text and 1.5 seconds.
All helper awaits, including final authority checks, share a 3-second overall
budget. Queries are limited to 256 characters and 16 tokens; generated excerpts
are at most 180 characters. Embedders/tests may lower these bounds, not raise them.
Cancellation releases owned wait timers/listeners and prevents late results.

Coverage is always `partial` when a cache is readable or `unavailable` otherwise.
`truncated` reports budget/limit exhaustion; a disposable tail is never proof of
complete persisted-history coverage. Cache failures do not become successful empty
full-history searches. Existing History request, cursor and authorization owners
remain; optional response metadata preserves older peers.

The [app presentation](../../../../app/src/features/conversations/conversation-search/README.md)
owns message-first ordering and excerpts. Focused tests are in `search.test.ts`;
their existence does not establish a final passing suite or installed acceptance.
