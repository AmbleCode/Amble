# App tool calls

Chat rows for a tool call made through a connected app's own server (`amble-connector-<id>`,
ADR-0161) read as the app and the tool, "Gmail · Send email", with the app's brand mark from
`ServiceBrandMark`, or its neutral tile when Amble has no mark for that app.

## What the feature owns

| File                 | Role                                                                          |
| -------------------- | ----------------------------------------------------------------------------- |
| `tool-call-label.ts` | Name parsing, the app name from its id, and the row title. Pure.              |
| `tool-call-icon.tsx` | One stable brand-mark icon component per app.                                 |
| `tool-name.ts`       | Readable tool names (`send_email` → "Send email"), shared with the tool list. |

The shared `tool-calls/presentation.ts` and `utils/tool-call-icon.ts` each have one call site.

## Name forms

| Provider                   | Form                                                         |
| -------------------------- | ------------------------------------------------------------ |
| Claude Code                | `mcp__amble-connector-<id>__<tool>`                          |
| A client that rewrites `-` | `mcp__amble_connector_<id with _>__<tool>`                   |
| Codex, Pi                  | `amble-connector-<id>.<tool>`                                |
| OpenCode                   | `amble-connector-<id>_<tool>` (an id has no `_`)             |
| Other namespaced tools     | `amble-connector-<id>/<tool>`, `amble-connector-<id>:<tool>` |

A provider that reports only its own title for a call (some ACP agents) keeps that title.

## Rules

- Presentation only. The stored tool name, the call, its detail sheet and every approval prompt
  keep the exact server and tool; the approval card titles itself from the request, not from this
  row.
- The app name comes from the id alone (`google-drive` → "Google Drive", with a short list of
  vendor spellings such as GitHub), so a row reads the same with an older host or without the
  catalogue.
- A provider's own canonical detail (read, shell, fetch …) keeps its label. Amble's own tools and
  every other MCP server are untouched.

## Tests

`tool-call-label.test.ts` covers every form above, names that must be left alone, app names, the
timeline presentation and the icon identity.
