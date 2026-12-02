# Parallel public research adapter

`readParallelResearch` uses injected registered MCP reads only: `web_search`
with the objective and one to three public queries, followed by `web_fetch`
for up to five distinct public sources. It never receives credentials, memories,
private page content or a conversation transcript. Source text is untrusted data;
the adapter retains at most five sources with 6,000-character excerpts and generic
limitations for partial search/extraction. It does not fetch returned URLs locally.
An optional asynchronous current-authority callback is forwarded to both fixed
read calls and checked between search and extraction. Existing callers can omit it.

The existing `integrations/song-mcp.callSongParallelReadTool` owns registered
authentication and transport. It accepts only the exact HTTPS Parallel endpoint
and the two fixed read tools, refuses redirects/SSE/retries, bounds one HTTP
response to 256 KiB and the request lifetime to 512 KiB, and accepts at most 128 KiB
of structured JSON after credential redaction. Structured JSON is rejected when
oversized rather than truncated into a misleading success. Existing reviewed
connection calls retain their previous 16k text contract unchanged.
The optional broker authority callback also fences each awaited MCP exchange;
signal/configuration checks run immediately after that callback, before dispatch.

Portions Copyright (c) Atai Barkai (MIT). Current provider contract was checked against the official
[Parallel Search MCP documentation](https://docs.parallel.ai/integrations/mcp/search-mcp)
on October 19, 2026. This implementation uses the pinned MCP tool interface,
not a new account setup or an automatic hosted-service activation.
