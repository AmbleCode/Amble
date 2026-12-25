# Tools (MCP servers)

**MCP** (computer settings) connects another application to the agents on one computer. Each
row is an MCP server: a program the host runs, or a URL it connects to, whose functions
agents can call. A CLI that speaks MCP over stdio is the Local command type, so this is
also how a command-line tool is connected.

Design: [ADR-0039](../../../../../../docs/adr/0039-host-mcp-server-registry.md).
UI spec owner: Claude, `MCP-TOOLS-UI-SPEC.md`.

## What this feature owns

| File                  | Role                                                                     |
| --------------------- | ------------------------------------------------------------------------ |
| `form-model.ts`       | Draft state, validation, argument and secret-row parsing. Pure.          |
| `paste-parser.ts`     | Reads `{"mcpServers": {...}}` and a bare `{name: {...}}` map. Pure.      |
| `support.ts`          | Derives the per-row agent-support hint from the provider snapshot. Pure. |
| `tools-list.tsx`      | Presentational owner: every state, the rows, the row menus.              |
| `server-sheet.tsx`    | Add/edit sheet: type, name, command or URL, secrets, advanced.           |
| `paste-sheet.tsx`     | Paste-a-config sheet and its live preview.                               |
| `section.tsx`         | The saved list, its editor sheets and the saved-connection test.         |
| `use-mcp-registry.ts` | The RPC hook and the write path.                                         |

The host counterpart is `app/packages/server/src/features/mcp/mcp-servers/`, and the wire
shapes are `app/packages/protocol/src/mcp-registry.ts`.

## Authority and secrets

- The registry is host state. `mcp.registry.list` and `mcp.registry.set` require
  `daemon.manage`, enforced in `operation-permissions.ts`.
- A registry entry carries credentials (stdio `env`, HTTP headers). The registry is
  **removed** from `publicDaemonConfig`, so the `daemon.read` path that answers
  `daemon.config.get` never carries it. The list returns summaries with secret values
  masked; only names cross the wire.
- A masked value sent back means "unchanged" and the host keeps the stored secret. A mask
  with nothing behind it is rejected.
- `amble` and the legacy `amble` alias are reserved for Amble's own injected tools and are rejected on write.
- The Tools destination gates on `server_info.features.mcpServers`. A host without it
  stores a registry but never applies one, so the surface says "Update {computer}" rather
  than offering a form whose saves would look successful and connect nothing.

## Page composition

The saved MCP list, including its empty-state Add/Paste and row menus, comes first,
then **Test a saved tool connection**. `screens/settings/amble-host-pages.tsx` composes
Amble Tools below them. The tab keeps the `mcp` route; the former `amble-tools` route
opens it too.

An unfinished editor is resumed instead of replaced, and both sheets use retained
presentation.

Read-only service drafts (GitHub, Linear) and the saved tools' declared UIs are on the
computer's **Connections** page (`features/connections/service-connections`).

## Behaviour worth knowing

- The registry is merged into the **launch** config only. A running agent keeps the tools
  it started with, and the UI says so in the header and in the remove confirmation.
- A server named in an agent's own request wins over the host-wide entry of the same name.
- Agent support is stated **once**, under the header, from the real
  `supportsMcpServers` capability: "Works with Claude and Codex. Pi can't use tools yet."
  Repeating it on every row made each row carry the same sentence. A row speaks for
  itself only when it genuinely differs, which today means `alwaysLoad`, a Claude-only
  behaviour. A provider that has not reported the capability is treated as unknown, and
  the note is omitted entirely rather than guessed.
- Per-transport support is **not** modelled: the host publishes one capability bit per
  provider, not per transport. A per-row note such as "SSE is unsupported here" would be
  invented, so it is not shown.
- Local commands run as the person's user account. The trust note is always visible on the
  local form and is deliberately not repeated on the remote form, where it would restate
  the type card instead of warning about anything new.

## Tests

- `form-model.test.ts`, `paste-parser.test.ts`, `support.test.ts`, `icons.test.ts` — the
  pure models.
- `tools-list.browser.test.tsx`, `sheets.browser.test.tsx` — states, layout and copy with
  the real theme, at 1280×800 and 390×844, dark and light. Captures land in
  `output/mcp-tools/visual/`.

## Remote sign-in (OAuth)

When the host advertises `server_info.features.mcpOauth`, an http/sse row menu offers
Sign in / Sign in again / Sign out and a status line. The browser opens on the computer, not
this device; the row says so while pending. The token stays on the host. See
`app/packages/server/src/features/mcp/mcp-oauth/README.md` and ADR-0150.
