# Public page reader

Public entry: `index.ts`. A host-owned static-text reader for explicit public URLs,
with injected current authority. It starts no listener, browser, model or timer
loop. It does not read a workspace or impersonate the interactive desktop owner.

Every URL and redirect is limited to public IPv4 HTTP(S) on its standard port,
without URL credentials. All DNS answers must be public; the chosen address is
pinned through the actual Node request lookup while preserving the original TLS
hostname/certificate check. No environment proxy, cookie jar, credentials, script,
subresource, cache or pooled connection is used. IPv6-only sources are unavailable.
One host-owned reader admits at most two active reads, with no automatic queue/retry.
At most three redirects,20 seconds,16KiB headers,2MiB uncompressed UTF-8 HTML/plain
text and24000 extracted characters. Compressed/binary/non-UTF-8 sources are rejected.

Basic static extraction never executes or renders source content. It is not a
browser DOM/readability engine, a screenshot or a claim that hidden/dynamic content
was read. Returned text is untrusted reference data. Empty and failed retrievals
do not create evidence. Authority is checked before resolution/request and before
return; the caller owns revocation signals. Aborted DNS waits cannot dispatch later.

The Node transport owns request/response closure. Only trusted composition can
inject a resolver/transport. Diagnostic codes exclude response text and credentials.
Tests are authored and pending resource admission; no live-network proof exists.
