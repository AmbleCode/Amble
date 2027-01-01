# Connectors

The app side of the Owner-only connector catalogue (ADR-0161): the apps whose own remote server
agents on a computer can use. The list is part of the computer's **Connections** page
(`features/connections/service-connections`), which shows one card per app. A connected app becomes an
ordinary host MCP server, listed under MCP.

## What the feature owns

| File                     | Role                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| `use-connectors.ts`      | Capability and authority check, then the two Owner RPCs: list and manage.                        |
| `use-agent-apps.ts`      | Rows, loading and refusal notices, and the lifecycle actions for the selected computer.          |
| `model.ts`               | Pure search, state labels, stage, main action, menu actions, setup steps, scopes, host names.    |
| `sheet.tsx`              | One app: status, the setup form, permissions, tools and details, with one main action.           |
| `setup-steps.tsx`        | The guided steps: vendor requirements, OAuth client, client ID, sign-in, or key (copy, links).   |
| `sheet-sections.tsx`     | Permissions, the details toggle, the footer with the main action and the menu, the hint line.    |
| `app-commands.ts`        | Pure app-command names, collision fallback, prompt and refusal codes (ADR-0333).                 |
| `app-mentions.ts`        | Pure matching and row action for apps offered after `@` in a chat composer.                      |
| `use-app-mentions.ts`    | The `@` menu's apps and the sheet that connects one (`app-mention-sheet.tsx`). Text only.        |
| `tool-list.ts`           | Readable tool names, tool search and the tool-list states.                                       |
| `use-connector-tools.ts` | One connected app's tools: capability, Owner check, the listing request (ADR-0334).              |
| `tools-section.tsx`      | The sheet's searchable tool list and its states.                                                 |
| `use-app-commands.ts`    | The composer's app commands for one agent: capability, Owner check, host list, menu rows.        |
| `icons/`                 | The logo or initial that identifies an app, and the licensed artwork ([guide](icons/README.md)). |

The screen sends a connector id and, only when the Owner typed one, a key, client id or
client secret. Endpoints, scopes, headers and approval defaults come from the host catalogue.
The key field is write-only: the response has `keySaved`, never the key. OAuth tokens stay in
`mcp-oauth/tokens.json`; keys stay in `<paseoHome>/connectors/accounts.json`.

The host also decides which apps are listed. The screen reloads the list after a disconnect or a
remove, because an app the host no longer lists can then disappear.

## The sheet: one main action per state

The footer carries one main action and a menu. Nothing else competes with it.

| State                       | Main action                             | Menu                                               |
| --------------------------- | --------------------------------------- | -------------------------------------------------- |
| Not connected               | Sign in with {app} or Connect           | none                                               |
| Waiting for sign-in         | Check sign-in                           | Start over, Cancel sign-in, Remove                 |
| Needs sign-in / Failed      | Sign in again or Replace key            | Test, Disconnect, Remove                           |
| Connected, not tested       | Test connection                         | Reconnect, Disconnect, Remove (and Refresh, OAuth) |
| Connected, verified         | none                                    | Test, Reconnect, Disconnect, Remove (and Refresh)  |
| Offline, older host, Viewer | no list is requested; the page says why | A Viewer is refused by the host as well as hidden  |

- When sign-in is one click, the sheet shows only that, and **Use a key** is a secondary button
  under it. Apps without a one-click sign-in show the ways side by side. A connection made with a
  key keeps opening on the key.
- **Disconnect** and **Remove** ask first. Cancel sign-in does not: nothing is saved yet.
- A sign-in finishes in the computer's browser, outside the app. While the sheet shows
  **Waiting for sign-in** it re-reads the list every three seconds (read-only), stops when the
  state changes, and refreshes the composers' app commands. Check sign-in does the same on demand.
- The setup steps come from the catalogue only. A plain sign-in is one step. An app that needs
  its own OAuth client has four: the vendor's requirement (preview or app registration), creating
  the client, pasting its ID, signing in. A key has two: create it, paste it.
- By default the host picks a free local port for the sign-in callback, so the OAuth client must
  be a desktop or local-address kind. Google's steps say **Desktop app**; for other vendors the
  sheet shows a copyable redirect address without a port.
- On a host that advertises `server_info.features.connectorOauthOptions`, the client step also
  offers an optional **fixed return port** (1024–65535). With one set, the sheet shows the exact
  `http://127.0.0.1:<port>/callback` address to copy, and Google's step allows a Web application
  or Desktop app client. An invalid port holds the main action back; a busy port comes back as
  `MCP_OAUTH_PORT_BUSY` and the host never moves to another port.
- On the same hosts, the host keeps the client ID (never the secret) while sign-in is open or
  unfinished. The sheet then shows **Using the client … you entered before** and signs in with
  `reuseClient`; **Use a different client** reveals the fields with the ID filled in and the
  secret empty. An older host gets neither option and receives neither field.
- The vendor console link is the catalogue's `consoleUrl` when the host publishes one (https
  only), else the app's own link for an older host, else the vendor guide.
- What agents can do (read, change, send, delete…) is listed once. The sign-in scopes, the server
  host and the account link are behind **Show details**.
- "Available" never claims the sign-in works; only a completed connection does.

The directory card for an app that is not connected says **Connect**. A first-run **Popular** row
shows only while nothing is connected and nothing is searched. It lists up to six apps the host
offers, skipping any that already has a connection or a sign-in in progress. The order is the
catalogue's `featuredRank`; the app's own list (Gmail, Calendar, Drive, Slack, GitHub, Notion,
Linear) fills any slots left, so an app that is only an account connection can still appear. An
older host publishes no ranks and gets the app's list as is.

## Card buttons

Every connection card, in the list and at the top of its sheet, keeps two icon buttons in its
top corner (`card-actions.tsx`). Each shows only when there is something behind it, and they sit
beside the card's pressable, so a press never also opens or connects the app.

- **?** opens the setup guide: the account connection's page on the account side, the vendor's
  guide on the app side.
- **i** opens the tool list (`tools-dialog.tsx`). It has what the host lists for the account
  connection (`connections.list.response.agentTools`, built from the registered definitions; an
  older host sends none) and, for an app with its own server, that server's tools plus the way
  to set them up. The account's read operations have no description of their own, so only their
  names and the group's note are shown.

## Tool list

A connected app's tool list includes what its server reports (ADR-0334): readable name, exact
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

`model.test.ts` covers search, status, the stage and main action of every state, the menu,
setup steps, permissions, scope sentences, console links, the port field and the connect request
for old and new hosts. `app-commands.test.ts`
covers names, collisions, the prompt and refusals; `use-app-commands.test.tsx` runs the hook
against a fake host (ready, reload, provider collision, loading provider commands, older host,
Viewer, host switch). `tool-list.test.ts` and `tools-section.test.tsx` cover readable names,
search and every tool-list state against a fake host whose only call is the listing. `sheet.test.tsx` runs the
hook and sheet against a fake port: the guided steps for Gmail and a key, the redirect copy, a
stuck account signing in again, a sign-in that finishes while the sheet is open, the menu and the
confirmations, the no-key response and the Viewer refusal, and the sign-in options: an older host,
the kept client and switching away from it, an invalid and a busy port, and the catalogue console
link. Fakes only; no vendor account is contacted.

## Tool names before connecting

Each app's page names the tools its server offers, connected or not (`tool-preview.tsx`).
A connected app shows its server's own list. Otherwise the names come from
`published-tools.json`, read on the date in `readOn`:

- `live`: the server answered `initialize` and `tools/list` without a sign-in.
- `code` with `url` and `licence`: the vendor's own open-source repository on GitHub (a README,
  tool table or tool definitions). Only names and one-line descriptions are taken. The page says
  it read source code, and that the server may differ.
- `url` alone: the vendor's documentation page, where the names stand in a tool table, list or
  heading. At most 128 are kept; `total` is how many the page named.

An app with no entry says no published list was found. Add a name only from one of these three
sources, never from memory or a guess, and check that the source describes the server the
catalogue connects to: a vendor's docs-search or self-hosted server has a different list. Descriptions are the vendor's own, cut to one line, and
are not translated.
