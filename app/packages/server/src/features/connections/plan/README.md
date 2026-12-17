# Connections plan gate

Connections are included in Amble Premium and above (owner decision, 2026-12-16). Only this gate
uses the rules below; relay, preview and other paid features still need a live verified lease.

## What decides

The host keeps what it last learned in `connections-plan.json` in the Amble home:

| Record                   | Connections                           |
| ------------------------ | ------------------------------------- |
| None, or damaged         | Blocked until the host verifies Paid  |
| Paid until the term ends | Allowed until that date               |
| Free                     | Blocked                               |

A verified paid lease writes "paid until `membershipExpiresAt`". Only a positive signal writes
"free": `{ "plan": "free" }` from the desktop (the account service answered Free, or the person
signed out), or a headless host account whose service answer is Free. A desktop quit, a lost
network, a lapsed ten-minute lease or an absent desktop change nothing.

The desktop keeps an undelivered sign-out in its profile until the computer accepts it. An older
host rejects `{ "plan": "free" }` and withdraws the lease as it does for `{}`. An older desktop
never sends it, so a host paired with one stays on "paid" until the term ends.

`server_info.features.connectionsIncluded` carries the answer to the Settings page.

## What blocked means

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
