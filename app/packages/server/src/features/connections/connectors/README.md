# Connectors

Host-owned connector catalogue and connected-account lifecycle (ADR-0161, owner decision
2026-11-25). Research and per-entry sources:
[`docs/research/connector-catalogue-composio-20261125.md`](../../../../../docs/research/connector-catalogue-composio-20261125.md).

## Shape

- `catalog.ts` is static data. One `ConnectorDefinition` per app, validated by
  `ConnectorDefinitionSchema` in `packages/protocol/src/connectors.ts`. An entry names the vendor's
  documented remote MCP endpoint, auth styles, scopes, key header shape, docs link and verification
  source. It never holds a credential, header value, permission default or enabled state.
- `service.ts` owns connect, test, refresh, disconnect and delete. Connect writes an ordinary MCP
  registry entry named `amble-connector-<id>`; tools then flow through `features/agent-session/bots/connections`
  (Ask first, prepared actions, run audit) with no new execution path.
- Connect accepts an optional `access: "read-write" | "read-only"`; absent means read-write, matching
  the vendor's default. Read-only uses the vendor's documented narrower address (GitHub
  `api.githubcopilot.com/mcp/readonly`, Linear `mcp.linear.app/mcp/readonly`) or narrower OAuth
  scopes (Gmail, Google Calendar, Google Drive, Slack) and saves the mode on the account record.
  Apps without a documented read-only mode refuse read-only with `CONNECTOR_READ_ONLY_UNSUPPORTED`
  rather than pretending client-side filtering made their server read-only. The catalogue advertises
  each app's `accessModes`.
- A connected app can switch access without disconnecting first: connect with the new `access`
  starts a fresh OAuth flow using the saved OAuth client (`storedClient`), or reuses the host-held
  API key for a keyed connection. A changed OAuth access mode drops the broader saved token before
  asking for the narrower grant. Per-tool approvals and Ask first are unchanged either way; new
  read-only tools run without asking while writes and sends still ask.
- OAuth tokens stay in `mcp-oauth` (`<paseoHome>/mcp-oauth/tokens.json`). API keys stay in
  `<paseoHome>/connectors/accounts.json`, mode 0600. Neither is returned over the wire, logged or put
  in a prompt. Disconnect and delete remove the token/key and the managed registry entry.
- A same-named registry entry this feature did not create is a conflict. Hand-registered servers
  are never overwritten.

## Which apps are listed

An app is listed only while there is a validated connection or a known good example for it (owner
decision 2026-11-29). `catalog-hidden.ts` names the entries left off for the time being, and
[the evidence record](../../../../../../../docs/research/connector-evidence-20261129.md) holds the
bar and each entry's evidence. A new entry needs a row there.

- Hiding keeps the definition in `catalog.ts`. Delete the hidden row to list the app again.
- A hidden app this computer still holds a server entry or key for stays listed, and can sign in
  again, replace its key, list tools, disconnect and be removed. It leaves the list once neither is
  held.
- `connect` for a hidden app with nothing saved returns `CONNECTOR_UNAVAILABLE`. This also answers
  an earlier client that still shows the row it just disconnected.

## Authorization and protocol

`connectors.catalog` and `connectors.account` require `daemon.manage` in
`operation-permissions.ts` and recheck live authority in `HostSettingsSession`. Viewers are refused
in both directions. The capability `server_info.features.connectors` gates the
client; message schemas carry `COMPAT(connectors)` tags. Every
refusal returns a `CONNECTOR_*` diagnostic code.

## Agent apps (ADR-0333)

`agent-apps.ts` answers `connectors.agent_apps.list`: the connected apps whose registry entry
still exists, each with the state of one agent's running conversation. The state comes from the
agent manager's captured launch (`getToolConnectionLaunch`) and its existing checks for agents that
never receive host servers (Manager, remote model or inference, Bots-managed). A signed-in or keyed
app is `ready` only when the captured launch carried the credential the host holds now: the host
compares SHA-256 digests of the launched header and the current one (key: the app's registry
entry; OAuth: the stored token, read without a refresh) and returns only the state. Nothing is
started, resumed, reloaded or refreshed. The composer turns the list into app commands.

## Tool list (ADR-0334)

`tools.ts` answers `connectors.tools.list` through the reviewed `tools/list` reader in
`integrations/mcp-diagnostics` (no tool call, redirect, SSE or sign-in flow). It sends the saved key
header or the current OAuth token bound to the saved URL, keeps names, titles and one-line
descriptions only, drops anything that repeats the credential, and runs at most two listings at
once for 10 seconds each.

## Vendor prerequisites

Entries state their real prerequisite instead of hiding it: Slack requires the Owner's own
registered Slack app (`requires-app-registration`), and the three Google Workspace servers require
Developer Preview enrollment and the Owner's own Google Cloud OAuth client (`preview`). A
documented endpoint is not proof of a working sign-in until the Owner completes one on their host.

## No broker

Each entry is the app vendor's own server. The brokered Composio add-on was removed on
2026-11-26 (ADR-0161). Its `connectors.composio` messages stay in the protocol and the host
answers them with `CONNECTOR_COMPOSIO_UNAVAILABLE` for an earlier 0.2.2 candidate client
(`COMPAT(connectorsComposio)`).
