# Task context plans

`index.ts` exposes explicit `prepare(scope, request)` and `use(scope, planId)`.
The coordinator injects current retained-agent authorization and the existing
skills catalog/Memory sources. Production uses `metadata` then `readSelected`;
at most 24 ranked bodies are resolved during preparation, and only selected
bodies are reread on use. The optional full `catalog` port retains fixture support.
Catalog administration keeps `daemon.manage`;
this service does not broaden it. Client-supplied content is never a source.

Preparation uses catalog metadata for deterministic lexical suggestions and
retains manual-only packages, unavailable companions, exclusions, selection
reasons, source revisions, scope and a UTF-8 output bound. Byte estimates are not
provider token measurements. Only explicit use produces reference text; it reads
the current catalog again, compares exact content as well as revision and rejects
withdrawn, unavailable or changed sources. `assertPlanCurrent` supplies the same
fresh-source check for transport egress without inserting context. Current authority is checked after
each asynchronous source read. The transport must keep its final egress guard.

Mandatory host guidance and tool configuration stay outside the plan. No setting
opts into automatic loading, provider execution, installation or indexing. A later
automatic-loading caller needs a separate explicit preference and admission owner.
Plans are ephemeral (64 per service), discarded on disposal; canonical messages,
drafts and provider history retain their owners. Old hosts show unavailable.

Retention map: catalog remains in Skills; decisions remain in Memory; unsent
insertion remains in Project context `onUse`; authority remains in the session
route and injected owner. Behavioral/denial tests live beside this service.
