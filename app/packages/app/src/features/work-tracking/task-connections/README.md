# Task connections

`TaskConnectionsPicker` composes public connector metadata over the existing
[Tools owner](../mcp-servers/README.md). Root composition supplies the selected
computer's masked registry summaries and actual loading, offline, feature and
permission state. The picker performs no registry fetch, save, OAuth flow or install.
Its embedded presentation accepts a caller's query and leaves the heading to the caller.
Connections and project context both use it.

GitHub and Linear open the existing add/edit sheet. New drafts use their documented
read-only HTTP endpoints and contain no credentials. Existing official endpoints
open their actual saved entry; names and host substrings do not identify a service.
Other tools and all advanced controls remain in Tools.

A registry entry proves **configuration**, not authentication, tool availability or
provider transport support. Those remain checked when the selected provider connects.
Running agents keep their launch configuration. The host continues to enforce
`daemon.manage` for registry access and provider permissions for execution.

## Sources and license decisions (2026-10-01)

| Service | Decision and source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub  | Reuse the [official GitHub MCP server](https://github.com/github/github-mcp-server), rather than implement a GitHub tool runtime. Its [source license is MIT](https://github.com/github/github-mcp-server/blob/main/LICENSE). The hosted endpoint supports PAT authorization; OAuth needs a configured client application. This feature proposes the remote read-only endpoint and does not bundle the server binary, Docker, source or a new SDK. A person can still configure the local server in Tools. |
| Linear  | Reuse the [official hosted MCP server](https://linear.app/docs/mcp), which documents `/mcp/readonly` and direct bearer/API-key authentication. Hosted service access is not an open-source distribution license. No third-party Linear implementation is copied or bundled.                                                                                                                                                                                                                                |
| Figma   | [Figma's official docs](https://developers.figma.com/docs/figma-mcp-server/) restrict remote access to catalog-approved clients. Amble approval is unverified. The picker offers official eligibility documentation, and existing saved entries remain editable, without a suggested new connection. Plan, seat, file access, client approval and authentication must be established by the actual provider/service. No Figma implementation is bundled.                                                   |

`catalog.test.ts` verifies endpoint identity, free draft names, secret-free defaults,
existing-entry preservation, read-only suggestions and the Figma eligibility gate.
Browser checks exercise callback behavior, distinct unavailable states and compact
layout. They do not prove provider authentication or live service access.
