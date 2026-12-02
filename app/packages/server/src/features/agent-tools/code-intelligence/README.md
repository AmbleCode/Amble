# Code intelligence

The retained host agent tool catalog composes `index.ts` as `code_intelligence`.
It provides read-only TypeScript/JavaScript declaration candidates and syntax
diagnostics for explicitly selected files. Results use the existing text and
structured tool-result paths, without a new editor, provider or RPC surface.

`symbols` returns declaration names, kinds, project-relative paths, one-based
locations and lexical scope labels. An exact `name` filter preserves collisions.
These are declaration locations, not semantic reference-to-definition resolution.
`diagnostics` returns syntax codes and locations with static safe explanations.
No source literals or compiler-generated quoted source are included.

Every response reports `syntax-only-selected-files`, `semanticAnalysis: false`,
`importResolution: false` and `typecheck: not-performed`. An empty diagnostic list
does not establish passing types, resolved libraries or healthy application code.
Snapshots include file revisions. A new call reads new snapshots; this feature
does not watch edits or maintain a project language-service cache.

The host injects retained caller identity, registry access and current principal
authority. Caller/root/project inputs are absent from the strict tool schema.
Actor, owner, session, project/workspace metadata and canonical roots are checked
again after awaits. Device authority requires workspace read/write, hub execution,
and Developer project membership. Viewer, foreign-project, internal-agent,
daemon-owned inference and remote-model routes deny. Retained ownerless local
Owner chats preserve their existing ownership semantics. Device paths compose
the Owner source-read policy (`DeveloperSessionPolicy` is retired, ADR-0146); all reads additionally use the
existing canonical filesystem gateway and sensitive-source policy.

Limits: eight files, 64 KiB per file, 256 KiB total, 100 results and 30,000 AST
visits. Two requests may be admitted per host service. Static compiler work runs
in a disposable worker with a three-second deadline, bounded V8 memory and stack,
and cancellation. No watchers, listeners or caches persist after requests.
TypeScript is already a production server dependency; missing runtime support
returns `CODE_INTELLIGENCE_UNSUPPORTED`. A custom in-memory compiler host disables
libraries and import resolution. No project configuration, plugin or script runs.

See [implementation and input-bound checks](../../../../../../docs/implementation/code-intelligence-20261008.md).
