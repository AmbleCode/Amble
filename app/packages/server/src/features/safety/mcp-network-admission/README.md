# MCP network admission

Includes MIT-licensed work, Copyright (c) 2025 Nous Research, in TypeScript. It reuses the
public-pages address policy (`isPublicPageAddress`, `publicPageWait`) rather than a second list.

## What it does

- `admitMcpUrl(url, signal, policy)` admits an MCP-originated URL. http/https only, no URL
  credentials. Denies loopback, RFC1918, CGNAT, link-local (including `169.254.169.254`),
  reserved ranges, all IPv6 (except IPv4-mapped, judged by the embedded IPv4), and single-label or
  `localhost`/`.local`/`.internal`-style names. Every address a name resolves to must pass; one
  private answer among public ones denies. Any port is allowed (MCP servers use them). A public name
  is looked up for IPv4 answers only, so a server that also publishes IPv6 is reached over IPv4;
  explicit and configured private hosts are looked up for both families.
- `createMcpAdmittedFetch(policy)` is a `fetch` that resolves once, then connects only to the
  admitted address (hostname kept for Host/SNI/certificates), so DNS rebinding between check and
  connect cannot redirect the request. Redirect mode is respected: `error` rejects any 3xx,
  `manual` returns it, `follow` (bounded to 5) re-admits every hop and drops `Authorization`
  across origins. No ambient proxy, cookie jar or cache.
- **Explicit local servers**: `allowedPrivateHosts` (`host` or `host:port`) admits that exact
  target. It is empty by default. Hosts and ports not listed stay denied, and a hostname grant does
  not admit its IP literal. Composition roots supply it; the wired seams default to
  `LYRE_MCP_ALLOWED_PRIVATE_HOSTS` (comma separated), read at call time.
- `filterMcpStdioEnv(ambient, configured)` withholds ambient variables whose names look like
  credentials (`*_API_KEY`, `*_TOKEN`, `*_SECRET*`, `*PASSWORD*`, `*AUTH*`, ...) from stdio MCP
  subprocesses; everything else is kept, and variables in the server's own `env` always pass.
  Names also withheld: `*_PAT`, `*PASSPHRASE*`, `*BEARER*`, `*COOKIE*`, signing/encryption keys and
  a bare trailing `KEY` (numbered rotation keys such as `DEEPSEEK_KEY_2` included).
- `scanMcpToolDescription(description)` returns advisory reasons a tool description looks like
  prompt injection (padded "ignore ... instructions", identity override, concealment, hidden
  blocks, exfiltration). The OMP bridge logs the reasons, never the text; nothing is blocked.
- `redactMcpError(message, secrets)` (patterns in `features/safety/secret-redaction`) / `mcpConfigSecrets(config)` mask configured header/env
  secrets, bearer/basic tokens, common provider token shapes, URL userinfo and secret-named query
  values.

## Where it is wired (narrowest seams)

| Seam                                       | Change                                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `integrations/mcp-diagnostics/http.ts`     | `fetch` -> admitted fetch; optional `network` argument                                        |
| `features/mcp/mcp-apps/service.ts`         | admitted fetch; optional `deps.network`                                                       |
| `integrations/bot-mcp/sources.ts`          | admitted fetch; optional trailing `network` argument                                          |
| `server/agent/providers/omp/mcp-bridge.ts` | HTTP and SSE transports use admitted fetch; stdio env filtered; connect-failure logs redacted |

With "Amble permissions" off, the owner's own agents skip these checks and the stdio environment
filter (`unrestricted`).

## Owner-configured servers keep working

Each wired seam passes the server URL the owner configured as `configuredUrls`. A request to
exactly that scheme + host + port is admitted implicitly (address resolved once and pinned), so an
existing localhost or LAN MCP server needs no new setting. The configured host fixes the class of
address it may reach:

- configured public name or public IP: every resolved address must be public. A name that
  rebinds to loopback, LAN or any private address is denied;
- configured loopback / LAN / CGNAT / unique-local literal, or a `localhost`, `.local`,
  `.lan`, single-label name: every answer must be loopback or private, never public;
- link-local (`169.254.0.0/16`, `fe80::/10`) and `fd00:ec2::254`, including IPv4-mapped forms,
  are denied even if configured or listed in `LYRE_MCP_ALLOWED_PRIVATE_HOSTS`;
- any other host:port, including a redirect target, gets the normal policy (public only, or the
  explicit allowlist). A redirect from a configured local server to another private host is denied;
  redirect mode `error` is preserved.

`LYRE_MCP_ALLOWED_PRIVATE_HOSTS` remains an additional explicit allowlist (any non-metadata
address for the listed host or host:port).

### Provenance per seam

| Seam                                                             | Treated as owner-configured?                                                      |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `mcp-diagnostics` (`readHttpToolCatalog`)                        | Yes: the registered config URL under host authorization                           |
| `mcp-apps`                                                       | Yes: `resolveServer` reads the host-owned selected registry                       |
| `bot-mcp`                                                        | Yes: registered connection config                                                 |
| OMP bridge (`OmpMcpBridge`)                                      | Each server's own URL from the session `mcpServers`; see the producer trace below |
| Agent-supplied URLs (tool arguments, page/fetch URLs, redirects) | No: they get the normal policy                                                    |

### Producer trace for the OMP bridge's `mcpServers`

Static trace of every writer of `AgentSessionConfig.mcpServers` that reaches
`providers/omp/agent.ts:2384`:

- **Host registry** (settings): merged in `features/mcp/mcp-servers/registry.ts` `withHostMcpServers`.
  Owner/host.
- **Authenticated client requests**: `protocol/src/messages.ts:1221` (create agent) and `:4286`.
  Written by a paired client under its session authorization, not by an agent.
- **Schedules**: `protocol/src/schedule/types.ts:46`, filled from the caller's own config.
- **Agent-callable tools** (`server/agent/tools/paseo-tools.ts`): no tool input schema contains
  `mcpServers`. The only reference is `:1118`, which copies the caller's own existing config into
  schedules; children inherit through `resolveInheritedProviderConfig` (`:1953`). Neither takes a URL
  from tool arguments. The create-agent schemas are `.passthrough()` (`:1513`), but the config is
  built from named fields plus the inherited config, so an extra `mcpServers` argument is not read.
- Project files: nothing in `packages/server/src` reads `mcpServers` from `paseo.json` or `.mcp.json`.

So no agent-callable path supplies a URL. Not provable here: an agent driving the daemon from its
terminal with the owner's own credentials is indistinguishable from the owner's client; that is the
owner's authority. Origin is not tracked per server at the bridge (`registry.ts` records only
external/runtime), and a stricter "registry-origin only" rule would break client-supplied local
servers, so it was not added. Tests: `omp/mcp-bridge-network.test.ts` (configured loopback admitted;
its redirect to another loopback endpoint and a configured metadata URL denied).

## What it does NOT cover

- **Provider-run tools**: Claude, Codex, OpenCode, Copilot and other providers start and talk to
  their own MCP servers and make their own HTTP calls. Amble cannot intercept those; they get no
  admission, env filtering or redaction here.
- stdio MCP servers can open any socket themselves. Env filtering limits inherited credentials
  only; it is not a sandbox. Credentials a server reads from files in the home directory remain
  readable.
- Agent shell/terminal/browser tools, and other `fetch` call sites (AI gateway, web search,
  public-pages reader which has its own stricter policy).
- There is no IPv6 public policy: a public IPv6 literal or a public server that publishes only IPv6
  is refused unless explicitly allowlisted.
- The OMP bridge's other error paths (tool-call errors surfaced to the model) are not redacted;
  only connection-failure logging is.
- Other MCP clients in the repo that were not found using the SDK HTTP transports.
- A proxy configured outside the process (OS/network level) is not inspected.
- Env-name matching is heuristic: a credential in a variable with an unremarkable name is kept.

## Tests

`mcp-network-admission.test.ts` (denial, rebinding mix, pinning, redirect re-check, explicit
allowlist, cancellation, env filter, redaction). Run:
`npx vitest run --config src/features/safety/mcp-network-admission/vitest.config.ts` from `packages/server`.
