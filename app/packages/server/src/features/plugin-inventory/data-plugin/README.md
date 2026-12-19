# Data plugin preview

Declarative plugin package importer/preview module for Amble. It reads a snapshot of a
repository (`Record<string, string>` of relative path to text content) at a pinned commit
and returns the parts Amble can safely import from a data-only plugin package.

This module is **not yet mounted** as an RPC handler or UI. It is a self-contained server
feature under `plugin-inventory/data-plugin/` for a future host plugin-install preview.

## Attribution

Adapted from Rakazo (`elie222/rakazo`), licensed under Apache-2.0. See `NOTICE` in this
folder.

## Security model

- **Never executes plugin code.** Only `plugin.json` JSON and markdown/text skill files
  are read as bounded text. There is no evaluation, dynamic import, subprocess, or script
  runner.
- **Pinned commit only.** Every preview requires a separate full 40-character lowercase
  hexadecimal git SHA. Branches, tags, short SHAs, and uppercase hex are rejected with
  `DATA_PLUGIN_UNPINNED`.
- **Remote HTTPS MCP only.** Accepted MCP servers have only `name` and `url`. URLs must be
  `https://` with no embedded credentials, no fragment, and no credential-like query keys,
  and must not point to localhost, `.local`/`.internal`/`.lan`/`.home`/`.localdomain`/
  `.home.arpa` names, loopback, private, link-local, multicast/reserved, IPv4-mapped, or
  single-label hosts. Headers, tokens, local/stdio transports, `command`, `args`, `env`,
  `stdio`, `lsp`, and other unsupported MCP fields are skipped with reasons, never
  imported.
- **Markdown/text skills only.** Skill paths are safe relative paths; unsafe paths,
  missing files, non-markdown/non-skill entries, NUL-containing text, and oversized files
  are skipped with reasons. Skills are read from the snapshot; the manifest may list skill
  paths, and when its `skills` array is omitted the preview discovers skills under
  `skills/<name>/`.
- **Preview lists skipped parts.** Unknown top-level keys and executable sections such as
  `hooks`, `scripts`, `commands`, `lifecycle`, and `lsp` appear in `skipped` with reasons.
  Missing or invalid required manifest fields reject the whole preview with a clear error.
- **Bounded and deterministic.** File count, manifest size, skill size, MCP server count,
  and skill count are limited. Output is ordered deterministically.

## Manifest

`plugin.json` is required at the snapshot root and must be a JSON object.

- `name` — required non-empty string.
- `description` — optional string.
- `version` — optional string in the general manifest schema; the preview core requires it.
- `skills` — optional array (defaults to empty in the general manifest schema).
- `mcp` — optional array (defaults to empty in the general manifest schema).
- Unknown and dangerous keys are preserved by the passthrough manifest schema and reported
  as skipped by the preview rather than imported.

## API

- `previewDataPlugin({ files, commit, limits? })` validates the pinned commit and the file
  map (unsafe or duplicate paths fail with `DATA_PLUGIN_PATH`), parses `plugin.json`, and
  returns:
  - `commit`
  - `manifest: { name, description?, version }`
  - `accepted: { mcpServers: [{ name, url }], skills: [{ path, content }] }`
  - `skipped: [{ part, reason }]`
- `parseGithubPluginUrl(url)` accepts only canonical `https://github.com/owner/repo`
  (optional `.git` and trailing slash), returning `{ owner, repo }`. The pinned commit is
  passed separately to `previewDataPlugin`. It rejects non-HTTPS, credentials, ports, queries,
  fragments, non-GitHub hosts, extra path segments and unpinned refs.
- `DataPluginError` with stable codes:
  - `DATA_PLUGIN_INVALID`
  - `DATA_PLUGIN_UNPINNED`
  - `DATA_PLUGIN_TOO_LARGE`
  - `DATA_PLUGIN_PATH`
- Strict Zod schemas and limits in `contracts.ts`: `PluginManifestSchema`,
  `PluginMcpServerSchema`, `RemoteMcpUrlSchema`, `PinnedCommitSchema`,
  `SafeRelativePathSchema`, `DataPluginManifestSchema`, `DataPluginMcpServerSchema`,
  `DATA_PLUGIN_LIMITS`.

## Limits

| Limit               | Default |
| ------------------- | ------- |
| Files in snapshot   | 500     |
| `plugin.json` bytes | 64 KiB  |
| Skill bytes         | 64 KiB  |
| MCP servers         | 32      |
| Skills              | 64      |

## Integration hooks (not mounted yet)

The module is intentionally pure and independent of the daemon, RPC, and UI layers.
Future integration points:

1. **Host plugin-install preview**: fetch the repository snapshot at the pinned commit,
   pass `files` and `commit` to `previewDataPlugin`, and show `accepted` plus `skipped` in
   the install confirmation UI before writing anything.
2. **RPC**: add a preview/validate method that accepts `{ url, commit }` (or uploaded
   files), runs `parseGithubPluginUrl` and `previewDataPlugin`, and maps `DataPluginError`
   codes to typed RPC errors.
3. **Install**: only after explicit confirmation, register accepted remote MCP servers and
   markdown/text skills through the existing host plugin permission owners. Skipped parts
   are never installed.

No RPC route, screen, or installer is registered by this folder yet.
