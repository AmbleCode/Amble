---
type: documentation
entity: feature
feature: Connections
version: 1.0
---

# Feature: Connections

> Part of [Amble](../../../../../../README.md)

## Summary

Connections is the computer-scoped page where people connect the third-party
applications Amble may read from: Google and Microsoft apps, Slack, Teams, Discord,
Linear, GitHub, GitLab, Jira, Asana, Trello, Notion, Airtable, Sentry and Figma.
It replaces the former **Integrations** surface and keeps every capability that
surface had.

It is also where agent apps live: the connector catalogue (`features/connections/connectors`, ADR-0161)
joins the same grid, one card per app. Account connections need a paid plan; agent apps are
listed on every plan.

One rule decides what a card opens (owner decision 2026-12-15): **if any way to connect needs
nothing typed, that opens first.** API keys, access tokens and your own client ID stay behind a
secondary button. In order:

1. The side that is already connected, or has a sign-in in progress.
2. The account's **Connect**, when the host can start its sign-in.
3. The app's own sign-in, when the vendor registers clients itself (`connectorSignInIsOneClick`).
4. Only then a form.

`one-click-order.test.ts` checks this against the host's whole catalogue, so a new connector is
covered without editing it. Each sheet links to the other side.

The page presents the host's catalogs as a card grid grouped by category. Each card
carries the provider's brand mark, a one-line description, the vendor and either a
connected state or an add action. A toolbar filter switches between what is already
installed and the whole catalog, and the application's detail sheet owns the token
editor, sign-in progress, account identity and disconnect.

## How It Works

### User Flow

1. Open **Customize → Connections**, or **Settings → computer → Add-ons →
   Connections**. Both routes (`integrations` and `service-connections`) render this
   page; the row sits where Integrations used to be.
2. Choose a category or filter to **Connected**. The count and the list come from the
   host's reported state, never from a switch or a detected tool. **Connected** shows no setup
   section; each row without an app card has **Manage**, which returns to **All connections**.

   | Kind             | Counted when the host reports                                    |
   | ---------------- | ---------------------------------------------------------------- |
   | Account or app   | the service or agent app is connected                            |
   | Password manager | it is on and detected; a locked one carries a **Locked** tag     |
   | Saved sign-in    | a site sign-in is saved                                          |
   | Slack            | the connection is enabled (the host reports no live state)       |
   | Other chat apps  | the connection is `online`                                       |
   | Agent peer       | A2A is on and the peer exists                                    |
   | Saved MCP tool   | it is signed in, or holds a key or environment value and has no  |
   |                  | failed or expired sign-in; app servers are counted by their card |

   The count is left off while a source has not answered. A source that cannot be read is named
   as unchecked instead of counted as nothing.

3. Select a card to open its sheet. A card for an app that is not connected says **Connect**;
   while nothing is connected, a **Popular** row above the categories suggests the usual first
   apps. An agent app's sheet has one main action for its state (see the
   [connectors README](../connectors/README.md)); the account connection's sheet is unchanged.
   - **Token applications** show an inline access-token field. The token goes to the
     selected computer; only connection status returns.
   - **Authorized applications** start the host's loopback OAuth flow on this
     computer. A remote client can view and disconnect but cannot start sign-in. Sign-in is
     the sheet's main action; pasting an access token sits below it in a collapsed
     **Advanced** section.
4. **Amble in your chat apps** keeps the Slack and channel-agent setup sections at the
   bottom of the page.
5. **Read-only tool setup** (`tool-setup.tsx`, composed by the Settings page on every plan)
   opens GitHub's and Linear's documented read-only MCP drafts, which the connector
   catalogue does not offer, links each service's setup guide and Figma's eligibility
   guide, and lists the UIs saved tools declare. All moved here from the former AI & agents >
   Tools & Prompts tab.

   The saved tools' UI browser ("Computer tool registry") had one place before this move:

   | Before                                     | Now                                                            |
   | ------------------------------------------ | -------------------------------------------------------------- |
   | AI & agents > Tools, under the saved tools | The computer's Connections page, under Read-only tool setup    |
   | Old links `.../mcp`                        | Open Tools & prompts; the browser is on `.../integrations`     |
   | Always shown to a managing connection      | Shown to a managing connection once at least one tool is saved |

   `.../service-connections` opens the same page. `mcp-apps/tools.browser.test.tsx` drives the
   browser from `ToolSetupSection`. MCP app views inside conversations are unaffected.

### Technical Flow

1. `ServiceConnectionsPage` composes `useServiceConnections` (host catalog, OAuth
   start/status, disconnect) and `useIntegrationConnections` (token save/remove).
   Both pause while the owning panel is hidden.
2. `model.ts` owns grouping, search and the installed filter; `providers.ts` owns the
   vendor name, description key and setup-guide link for each provider id.
3. `AppMarkTile` (connectors feature) marks each card and sheet: the provider's mark in
   `components/icons/service-brand-marks.tsx`, else the app's
   [bundled logo](../connectors/icons/README.md), else the app's initial.
4. Cards measure their container once and use the shared fluid-grid helper
   (`components/fluid-grid.ts`) for two columns on desktop and one on compact widths.
5. Every action keeps its existing owner: `connections.oauth.*` and
   `connections.list` for authorized apps, `integrations.connection.*` for token
   apps, and the Slack/channel-agent features for chat platforms.

## Implementation

| Module                                                                  | Symbols                                                                                                             | Role                                                                 |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [Public entry](index.ts)                                                | `ServiceConnectionsPage`                                                                                            | Feature export used by Settings and Customize                        |
| [Page](page.tsx)                                                        | `ServiceConnectionsPage`, `ConnectionCard`, `ConnectionSheet`                                                       | Grid, filter, search, detail sheet                                   |
| [Connected model](connected-model.ts)                                   | `connectedItems`                                                                                                    | What counts as connected besides app cards                           |
| [Connected reads](use-connected-items.ts)                               | `useConnectedItems`                                                                                                 | One host read per kind                                               |
| [Directory model](directory-model.ts)                                   | `mergeConnectionEntries`, `groupConnectionEntries`                                                                  | One card per app across both catalogs                                |
| [Model](model.ts)                                                       | `groupServiceConnections`, `filterServiceConnectionsByView`, `countInstalledConnections`, `serviceConnectionAction` | Pure presentation logic                                              |
| [Provider metadata](providers.ts)                                       | `CONNECTED_APPLICATION_META`, `connectedApplicationTokenCopy`                                                       | Vendor, description keys, setup links, token copy                    |
| [Host hook](use-service-connections.ts)                                 | `useServiceConnections`                                                                                             | Catalog read, OAuth attempts, disconnect                             |
| [Brand marks](../../components/icons/service-brand-marks.tsx)           | `ServiceBrandMark`, `SERVICE_BRAND_MARK_IDS`                                                                        | Colored provider marks                                               |
| [App logos](../connectors/icons/README.md)                              | `AppMarkTile`                                                                                                       | Bundled catalogue logos with the initial as fallback                 |
| [Grid helper](../../components/fluid-grid.ts)                           | `cardGridColumns`, `cardGridWidth`                                                                                  | Shared fluid columns                                                 |
| [Settings destination](../../screens/settings/settings-destinations.ts) | `HOST_SETTINGS_DESTINATIONS`                                                                                        | One visible Connections row; `service-connections` is a hidden alias |
| [Customize tab](../customize/model.ts)                                  | `CUSTOMIZE_TAB_LABELS`                                                                                              | Connections label at the former Integrations tab position            |

## Configuration

Authorized applications need OAuth client configuration on the selected computer
(`~/.amble/service-connections/oauth-clients.json`). Without it the host
reports `unavailable` with `oauth_not_configured`, and the page says the computer is
not set up rather than offering a sign-in that cannot succeed. Google needs a client
secret, which only release builds carry, so a source build reports Google this way. Token applications
need no host configuration beyond an updated host that advertises
`integrationsConnections`.

## Edge Cases & Limitations

- Agents read authorized apps through the host's read tools. The host reports
  `contentReadable` per service from the same adapter lookup `connections_read` uses; the
  detail sheet says reading is not available only when that is `false`. Hosts that omit it
  show no note. Token apps read the exact links a person shares.
- A remote client cannot complete the loopback OAuth callback. The sheet disables
  Connect and a warning at the top of the sheet names the computer to sign in on, and
  says whether this app reaches it over relay, over the network, or is on that computer
  without using its local connection. The route is read from the saved connection type.
- Hosts without `serviceConnections` keep the unsupported state; hosts without
  `integrationsConnections` show the update-host hint instead of a token field.
- Browser fixtures prove presentation and interaction against synthetic host data.
  They do not prove real OAuth consent, provider reads, installed desktop or
  physical-device acceptance.

## Overview

The top of the page lists what is connected with what agents may do with each app, then what can
start an agent: event triggers, the Slack agent, chat apps and agent peers, with who may start each
and what it can reach (`access-overview.tsx`, `access-model.ts`). It reads each list from the owner
that already holds it (`use-access-overview.ts`) and stores nothing, changes nothing and moves no
permission. A source that cannot be read is named as unchecked; "nothing can start an agent" is said
only when every source was read, and "nothing is connected" only when both app lists were.
Timed schedules and Bot responsibilities are not listed; the card says they are elsewhere.

A one-click connection is drawn as `SignInCard` (`../connectors/sign-in-card.tsx`) on both sheets:
"Continue with …" while it can be started, then waiting, failed or connected with Disconnect. Keys,
tokens and an own client stay below the card.
