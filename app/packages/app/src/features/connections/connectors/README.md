# Connectors

The app side of the Owner-only connector catalogue (ADR-0161): the apps whose own remote server
agents on a computer can use. The list is part of the computer's **Connections** page
(`features/connections/service-connections`), which shows one card per app. A connected app becomes an
ordinary host MCP server, listed under Tools & prompts.

## What the feature owns

| File                     | Role                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| `use-connectors.ts`      | Capability and authority check, then the two Owner RPCs: list and manage.                        |
| `use-agent-apps.ts`      | Rows, loading and refusal notices, and the lifecycle actions for the selected computer.          |
| `model.ts`               | Pure search, state labels, real requirements, host names and diagnostic copy.                    |
| `sheet.tsx`              | One app: requirements, connect, test, refresh, disconnect, remove, and the account link.         |
| `app-commands.ts`        | Pure app-command names, collision fallback, prompt and refusal codes (ADR-0333).                 |
| `tool-list.ts`           | Readable tool names, tool search and the tool-list states.                                       |
| `use-connector-tools.ts` | One connected app's tools: capability, Owner check, the listing request (ADR-0334).              |
| `tools-section.tsx`      | The sheet's searchable tool list and its states.                                                 |
| `use-app-commands.ts`    | The composer's app commands for one agent: capability, Owner check, host list, menu rows.        |
| `icons/`                 | The logo or initial that identifies an app, and the licensed artwork ([guide](icons/README.md)). |

The screen sends a connector id and, only when the Owner typed one, a key, client id or
client secret. Endpoints, scopes, headers and approval defaults come from the host catalogue.
The key field is write-only: the response has `keySaved`, never the key. OAuth tokens stay in
`mcp-oauth/tokens.json`; keys stay in `<paseoHome>/connectors/accounts.json`.

The host also decides which apps are listed, and each app's `accessModes` (read-write always;
read-only where the vendor documents a narrower endpoint or scope). The screen reloads the list
after a disconnect or a remove, because an app the host no longer lists can then disappear.
For an app that supports read-only, the sheet offers **Read only** or **Read & write** in every
state. Before connecting the choice travels on connect (`access: "read-only"`; read-write omits
it). On a connected app, choosing the other mode calls connect with the new `access` in place:
a keyed connection reuses its saved key, and an OAuth connection reuses its saved client and
starts a fresh sign-in; the connected sheet says when the saved connection is read-only.

## States

- **Not connected**: connect by sign-in or a key.
- **Waiting for sign-in**: the browser flow opened on the host; Test rechecks it.
- **Connected**: a successful test or completed sign-in. **Connected, not tested** is a saved
  key whose vendor has no documented test address; it is not called verified.
- **Needs sign-in / Failed**: mcp-oauth's state, with its diagnostic code.
- **Offline, older host, Viewer**: no list is requested, and the page says why. A Viewer is
  refused by the host as well as hidden here.

Requirements are shown from the catalogue: vendor preview, required app registration, the
Owner's own OAuth client, and the vendor page that issues a key. "Available" never claims the
sign-in works; only a completed connection does.

## Tool list

A connected app's sheet lists the tools its server reports (ADR-0334): readable name, exact
name and one-line description, with search. It reads `connectors.tools.list` once per computer,
app and connection, and keeps the answer for five minutes. It never calls a tool or changes an
approval.

- States: reading, no tools, shortened list, error with its `CONNECTOR_TOOLS_*` code and Try
  again, and the unavailable cases (offline computer, older host, Viewer). Nothing is asked in
  those cases.
- Apps on SSE servers return `CONNECTOR_TOOLS_UNSUPPORTED`.

## App commands

The composer offers `/<id>` for each app connected on the agent's computer (ADR-0333), for
example `/gmail summarize unread`. Sending it replaces the text with a prompt that names the app's
`amble-connector-<id>` MCP server, followed by the request. It is an ordinary message: send,
steer, interrupt and queue keep their rules, and every tool call keeps its approval.

- The host says per agent whether the running conversation launched with the app and with the
  credential the host holds now (`connectors.agent_apps.list`). A chat that started before a
  sign-in finished, or holds a replaced key or token, needs a reload. `reload` and `not-running` keep the draft and say what to do,
  with `CONNECTOR_APP_RELOAD_REQUIRED` or `CONNECTOR_APP_NOT_RUNNING`. An agent that never
  receives the computer's MCP servers (no provider support, Manager, remote model, Bots-managed)
  gets no command.
- Built-in, plugin and provider commands keep their names. A colliding app becomes
  `/<id>-app`, or gets no command when that is taken too. Commands appear only after the
  provider's own commands have loaded.
- The list is keyed by computer, agent and lifecycle state, and the Connections page invalidates
  it after every connect, test, refresh, disconnect or remove.
- Not offered: new chat drafts, Viewers, offline computers and hosts without
  `server_info.features.connectorAgentApps`.

The one-command-per-app idea comes from neunzig-zehn/paseo-composio (MIT). Only the idea was
taken; no code was copied and nothing contacts Composio.

## No broker

Amble connects to each app's own server. It has no Composio or other brokered path (owner
decision 2026-11-26, ADR-0161).

## Tests

`model.test.ts` covers search, status, requirements and diagnostics. `app-commands.test.ts`
covers names, collisions, the prompt and refusals; `use-app-commands.test.tsx` runs the hook
against a fake host (ready, reload, provider collision, loading provider commands, older host,
Viewer, host switch). `tool-list.test.ts` and `tools-section.test.tsx` cover readable names,
search and every tool-list state against a fake host whose only call is the listing. `sheet.test.tsx` runs the
hook and sheet against a fake port: connect, test, the no-key response and the Viewer refusal.
Fakes only; no vendor account is contacted.
