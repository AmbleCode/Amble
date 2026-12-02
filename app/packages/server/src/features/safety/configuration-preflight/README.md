# Selected configuration preflight

`index.ts` exposes a pure bounded scanner and an injected selected-package service.
Existing setup-import, trusted plugin and MCP exact-preview owners supply only the
explicitly selected inventory. No path reads, subprocesses, installation, network,
approval or runtime diagnostics occur here. Missing coverage and malformed formats
remain incomplete/unavailable. Findings contain fixed codes and inventory ordinals,
never credentials, commands or source strings. Complete means static coverage only.

The binding hashes exact source/version/files/inventory state. The review owner
uses `assertPreflightCurrent` before its existing apply; version/content changes
require a fresh existing review. A report grants no execution or plugin sandbox.

Retention: selected source reads → existing filesystem/import owner; trust/install
and apply → existing exact-reviewed owner; runtime connection results → tool
diagnostics; static summary → app configuration-preflight public panel. Denial,
revocation, bounded malformed inventory, redaction and changed review tests are
in `index.test.ts`. Integration acceptance belongs to the coordinator.
