# Connections plan gate

Connections are included in Amble Premium and above (owner decision, 2026-12-16). The host's
verified tier decides; an unknown or unverified tier is Free. On Free:

- agent launches leave out the `amble-connector-*` servers, and a permission request for one is
  denied in a chat that started earlier;
- `connections_get_context`, `connections_read`, `integrations_get_context`, Manager connector
  sources, Bot connection actions on connector apps and MCP app views of them refuse;
- connecting an app or saving a token is refused. Listing, disconnecting and removing still work,
  and nothing saved is deleted.

Hand-added MCP servers, model provider accounts and chat apps are not affected.

A chat started while Premium keeps the server settings it launched with. A provider that runs a
connector tool without asking the host (an auto-approve mode, or a tool already allowed) is not
stopped until that chat is reloaded.
