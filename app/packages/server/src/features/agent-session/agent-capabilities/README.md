# Agent capability guidance

`index.ts` exports `AMBLE_CAPABILITY_INSTRUCTIONS`, a concise product map from
ordinary requests to existing Amble workflows. Session preparation appends it to
the runtime-only host instruction field alongside host instructions and product
wording. It requires no installed skill, project file or enabled browser tools.
It does not register tools or confer access. Current tool schemas, feature flags,
platform support, host authorization and UI confirmation owners remain authoritative.

The map distinguishes callable workspace/browser/orchestration tools from
UI-owned execution and admission. `get_capabilities` discovers the actual caller
catalog and scoped live UI owners; `open_workflow` opens an exact owner without
starting its action. Optional Publish tools inspect/prepare/recover an immutable
preparation only; trusted review and execution remain in Publish. Missing original
caller provenance is unavailable. No direct native desktop input or agent download
bridge is enabled; view focus still only reveals existing views. The bundled `skills/amble` reference
provides more detail and installs through the existing skill-sync owner.

AgentManager owns composition on create/reload without persisting the guidance
in user settings. Its tests exercise that lifecycle and preserve the existing
tool enablement/policy tests. Provider delivery still depends on the adapter;
see [project instructions](../project-instructions/README.md) for the existing
delivery and compaction limits. No live-provider compliance, installed update,
publication or physical-device behavior is established by a prompt test.

`AMBLE_FILE_PATH_REQUEST_RULE` (exported, interpolated into the map and pinned by
`delivery.test.ts`) makes "download/send/link me that file" mean the file's path, not a
transfer; see the [implementation note](../../../../../../docs/implementation/agent-file-path-guidance-20261027.md).

When a feature/tool changes, update both this product map and the bundled skill
reference. The [implementation record](../../../../../../docs/implementation/agent-capability-guidance-20261022.md)
maps the current owners and validation.

`catalog.test.ts` constructs ordinary, conditional, native-manifest, restricted
Manager and voice catalogs with inert ports. It compares their tool names and the
Bot Slack allowlist to the installed `skills/amble/references/tool-index.json`,
then compares managed/remote file and remote-discovery descriptors. No handler,
provider, network service or terminal is executed. New names in these catalog
variants fail the coverage check until their intent/availability documentation is updated. External
MCP servers, plugin-configured servers and provider-native definitions remain
live discovery; the built-in union is not a permission grant or an exhaustive
snapshot of arbitrary installed integrations.

The guard also requires the agent process manifest to contain every eligible
ordinary schema. OpenCode's native and compact presentations intersect their
bound session catalogs with that manifest. Schema-only registration must deny
unbound execution before resolving access or calling a service; it adds no grant.
