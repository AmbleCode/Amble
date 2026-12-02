# Song public research sources

`registerSongResearchToolsInScope` composes the canonical Amble gateway, current
Song Knowledge policy and `integrations/public-pages`. It creates no agent/model,
runtime or new wire API. `read_bot_public_sources` reads one to five explicit URLs
in sequence, under a30-second overall bound, deduplicates final source URLs, reports
partial/failed reads and rechecks the exact current binding/policy before delivery.

Research permission comes only from the current host binding; input never chooses
an owner, agent, credential, proxy or network policy. Changing the binding invalidates
the in-flight operation. A separate existing `record_bot_research` invocation saves
the agent's grounded brief and citations. Reading alone saves nothing and never
claims a model summary or a verified fact.

When the host injects `BotsResearchToolPort.topicSearch`, the same canonical
gateway also registers `search_bot_public_sources`. The agent supplies an objective
and one to three queries, plus an exact saved Parallel service name when more than
one is configured. The host configuration owner resolves the registered fixed
endpoint and credentials. No service is configured or activated by registration.

The tool retains its exact Agent actor, current Knowledge/Page binding and research
policy, runtime lease and configuration revision across search/extraction. An optional
async authority callback runs before and after MCP handshake exchanges and before
`tools/call`, so a revoked or expanded grant cannot inherit a pending handshake.
Only the objective, queries and returned public URLs reach Parallel; no ambient
memories, transcript, private pages or model call is added. The existing Parallel
adapter bounds results to five actual source URLs and 6,000-character excerpts,
reports missing extraction and fails explicitly when no usable source exists.

Topic search creates no brief or capture. `record_bot_research` remains the explicit
save path. The separate Owner-only dedicated research runner retains its selected
independent model and RPC. Native desktop control, client preview and interactive
browser owners retain their separate grants.

Focused tool/broker tests cover denial before parse, wrong actor/target, strict
bounded queries, registered service selection, cancellation and late lease cleanup,
binding/policy/config changes, partial/empty sources and held real MCP initialize
revocation with zero subsequent `tools/call`. Input-bound results live in
`output/song-parity-team-20261019/computer/agent-search-*.json`.
No live provider, external request, package/dependency change or service is started
by importing or registering this module.
