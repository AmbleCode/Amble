# OpenCode startup ownership

The production v1 adapter remains `../opencode-agent.ts`, composed through the
existing provider registry. This directory's `index.ts` is its public entry for
account, continuation, catalog-revision, context-cache and branding helpers.

Inherited OpenCode profiles publish the existing OpenCode mark through snapshot
SVG metadata when they have no explicit artwork. This also covers older saved
Go keys whose direct-key source metadata is absent. Branding uses the registry's
actual inheritance, never the profile name or ID; it does not infer a key source,
grant native-account status or modify configuration. Client selection, models,
custom artwork, credentials and authorization retain their existing owners.

`OpenCodeModelContextCache` keeps model limits within one live event-source
generation and exact directory. A successful catalog supplies the same limits
to session startup. Concurrent cold reads join; failed reads are retryable;
failed catalog discovery invalidates that generation's context. Generation
ownership uses weak references and each generation retains at most 64 recent
directories. Existing sessions retain their own snapshot after cache eviction.

Cold context reads retain the shared metadata queue and use a five-second
abortable deadline. A failed optional read leaves context capacity unknown;
it does not fail an already allocated native session or substitute another
directory's limits. Model/mode admission and managed-service role validation
remain required in their existing owners.

Each saved native account already owns a separate server manager. It can reuse
that manager's current server when the bridge carries only session-ID variables.
Additional environment overrides, external MCP configuration or missing bridge
support retain dedicated acquisition and the existing selected-account pinning.
Continuation lookup, archive, image review and revocation retain their owners.

Initial local-model startup checks reachability once. The connection closure
retains its check for later reconnection, and later turns still validate their
own reachability. The adapter owns no new background metadata refresh lifecycle.

Host logs record bounded creation stage fields without prompts, paths,
environment values or native error payloads. Existing managed-account diagnostic
redaction remains intact. Journal logs correlate reserved workspace/agent IDs;
adapter logs cover acquisition, native allocation and context metadata.

Startup/cache regressions, existing permission and account suites, measured
fixtures and installed-device limits are in the
[implementation record](../../../../../../../../docs/implementation/agent-creation-latency-20261018.md).

## Amble tools load on demand

A session sends two Amble tool definitions, `amble_tools` (find a tool and read its schema) and
`amble_call` (run it), instead of one per tool. Permission is still asked under each tool's own name,
and the timeline shows the tool that ran. To send the full list, set
`AMBLE_OPENCODE_TOOL_LIST=full` in the provider's environment; a catalog over 96 tools still loads on
demand, because providers cap the tool list.
