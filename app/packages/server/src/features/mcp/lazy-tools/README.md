# Lazy tool catalog

Host-side, provider-neutral lazy tool loading, adapted from Rakazo's tool-search bridge
(`elie222/rakazo`, Apache-2.0). It is **not yet wired to a provider adapter or RPC**.

## How it works

- The host builds a catalog of server-owned tool definitions (name, description, optional
  server, JSON input schema, optional keywords and `alwaysLoad`).
- `buildVisibleCatalog(tools, options)` returns the always-visible tools under a character
  budget (`budgetChars`, default 12,000) and visible count cap (`maxVisibleTools`, default 40).
  Pinned tools (`alwaysLoad: true` or named in `alwaysLoadNames`) always stay visible in input
  order even when over budget; `overBudget` reports that. Unpinned tools fill in input order
  until the next would exceed the budget or cap and are otherwise deferred.
- `searchTools(tools, query, { limit })` requires every query token to appear in the tool's
  combined name, description, keywords or server fields (case-insensitive). Name matches weigh
  most, then keywords, server and description; ties break by name. Empty queries return `[]`.
- `describeTool(tools, name)` returns an exact clone of one definition or `null`.
- `createLazyToolGateway({ tools, authorize, invoke? })` exposes `visible`, `search`,
  `describe` and `call`. `call(name, args)` loads definitions only from the host catalog,
  validates `args` as a JSON object, re-runs `authorize(name, args)` every time (fail closed on
  false or throw), and only then invokes `invoke(name, args)`. Failures use stable codes:
  `UNKNOWN_TOOL`, `DENIED`, `INVALID_ARGS`, `NO_EXECUTOR`. `LazyToolError` carries the same
  codes for validation helpers.

## Relationship to Claude `alwaysLoad`

The Claude provider already maps MCP `alwaysLoad` natively. This module is the
provider-neutral bridge for providers without native deferred tool loading (visible list +
search/describe/call meta-tools) and a deterministic catalog for tests. A future adapter
should expose the visible list as meta-tools and route calls through the gateway so deferred
tools keep the same authorization and approval gates as direct tools.

## Provenance

Adapted from Rakazo (`elie222/rakazo`, Apache-2.0). Implementation is original Amble code; see
root `NOTICE` and `legal/licenses/rakazo-Apache-2.0.txt`.
