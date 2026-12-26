# Service connections

`index.ts` is the public server entry point. The existing Session owns ingress,
egress, current host management authority and disposal; `session.ts` owns the four
additive `connections.*` operations. OAuth attempts belong to that authenticated
session and do not transfer between sessions. Unknown attempt IDs return `expired`.
Session also advertises `server_info.features.serviceConnections` for host managers;
the existing client capability gate keeps previous hosts unavailable for these new RPCs.
`authority.ts` requires an active local host manager or a freshly revalidated remote
Owner principal. Missing remote provenance, Developers and app-only viewers fail closed.

`catalog.ts` lists fourteen read-only OAuth services and the six wire-settable token
readers. Each OAuth row carries its own read-only scope list, and `oauth/flow.ts` requests
only that row's scopes, so adding a service cannot change the consent an existing
connection already holds. The newer token readers (GitLab, Jira, Asana, Trello, Airtable,
Sentry, Figma) live in `integration-context` and are deliberately absent from
`TOKEN_SERVICES`: saving or listing a token provider travels through the closed
`IntegrationConnectionProviderSchema`, which is compiled into client icon maps and the
Integrations form. A row whose Connect action cannot complete would be a placeholder, so
the rows wait for one client change that can carry the IDs. The existing token readers
still use `integration-context/index.ts`; their credentials, save/remove operations,
generation checks and old-client lists are unchanged. OAuth disconnect only accepts OAuth
service IDs and never removes a token reader's credentials.

`oauth/clients.ts` loads explicit host OAuth client registrations, or callers inject
them through `CreateServiceConnectionsOptions.clients`. Missing/unreadable/invalid
configuration returns `oauth_not_configured`, with no provider request or listener.
Endpoints and scopes come from the reviewed catalog, never from wire arguments.

Two connection paths exist for these services. The durable one is Amble sign-in:
official builds carry Amble's client IDs, and for Google the Desktop client's secret
(injected at build time, never committed; see `oauth/default-clients.ts`). A build without
the secret reports Google as `oauth_not_configured` instead of starting a sign-in that
cannot finish. The host file overrides them per vendor. The manual one is
`connections.oauth.token.save.request`: the owner pastes an access token the provider
issued, and it is stored encrypted with the provider's usual hour. A pasted token has
no refresh path, so the row returns to `needs_reauth` when it lapses; the sheet says
this before the person pastes anything. Nothing is sent to the provider at save time.

`connections.oauth.client.save.request` remains for hosts that must register their
own client instead of using the shipped one. The host resolves the vendor from the
service ID, trims and validates the ID and optional secret, merges them with the other
vendor's existing entry and writes `oauth-clients.json` owner-only. The cached client
config is then re-read, so that vendor's rows move from `oauth_not_configured` to
`not_connected`. The response carries the updated row, never the stored values.
Saving again replaces the vendor's entry; disconnecting a service leaves it in place.

`oauth/flow.ts` owns bounded five-minute attempts, random state and PKCE S256,
loopback-only listeners, single-use callbacks, token exchange cancellation and
cleanup. A callback may carry 64 KiB of headers, because the browser adds every cookie
it holds for `localhost` regardless of port; anything larger gets a readable 431 page and
leaves the attempt pending for a reload. `oauth/exchange.ts` bounds token responses to 64 KiB and 15 seconds,
rejects redirects and incorrect scopes, and discards provider error bodies.
`oauth/storage.ts` stores AES-256-GCM credentials bound to the service ID. The local
key, ciphertext and revision markers use the existing private-file/Windows ACL
owner. Disconnect writes a revision tombstone before removal so an outstanding
callback in another session cannot recreate a disconnected credential. Credential
replacement also changes the revision. These synchronous publication checks rely
on the normal single-daemon host owner; this is not a multi-process credential DB.

Connection status proves local credential storage only. No identity API is called,
so an account label is absent unless a future verified adapter supplies one.
Expired credentials show `needs_reauth`. Refresh tokens are encrypted and retained,
and `oauth/refresh.ts` exchanges them shortly before expiry.

`oauth/adapters.ts` composes the reviewed read-only adapters. `connections_read`
runs exactly one operation on a connected service: it rechecks authorization
around the provider call, refuses operations the adapter does not declare, and
returns bounded plain text with no credentials. Through this tool sending, modifying, deleting,
monitoring and account identity remain unavailable. Disconnect deletes Amble's
local credentials; it does not revoke provider consent.

Every list and search output carries the ID that its follow-up read takes, so a new
`get_*` operation needs a list that returns its input. Gmail and Outlook
`list_recent_mail` returns the newest inbox mail without a query (10 by default, 25 at
most, previews only). SharePoint `list_lists` supplies the `listId` for `list_items`.
Google Docs and Sheets have no listing of their own: their IDs come from Google Drive
`list_files` or from a link the person shares.

A pasted access token is refused as `invalid_token` when it is plainly something else:
a bare GUID, a Google client ID or secret, a refresh token or sign-in code, an email
address or a link. Passing this check does not prove the provider accepts the token.

`agent-context.ts` supplies public status and truthful workflow guidance.
`tools.ts` registers `connections_get_context` through the central ordinary agent
catalog. Registration skips voice-only, Manager-coordinator, disabled-policy and
missing-port scopes; the process manifest carries the schema while execution requires
a bound caller, so an unbound invocation fails closed. `agent-tools.ts` resolves the
caller's original Owner principal, workspace `cwd` and project placement, rechecks
them around the produced result, and denies Developers, app-only viewers,
foreign-daemon, remote-model, retired and mismatched-placement callers. Existing
`integrations_get_context` stays registered and reads supported user-shared links
through its existing owner.

## Writes (ADR-0439)

`actions/` offers a signed-in service's writes to Bots Connections as a host connection, so the
existing prepare and run machinery holds them; this feature has no approval path of its own. Today
that is GitHub only: with a saved token, `amble-service-github` offers `create_issue` and
`add_issue_comment`. Nothing is offered to a Bot until the Owner turns Connections on, refreshes
and enables that connection.

Every call waits for the Owner and is allowed once. Ask first cannot be switched off, and no
standing answer or auto-review applies (`ownerOnly` in
`features/agent-session/bots/connections`). A replaced or removed token voids what was prepared
with the old one. A read-only token gets a refused write and keeps reading; to write, save a token
with Issues read and write (fine-grained) or `repo` / `public_repo` (classic).

The gate covers Amble's tools. A shell or file tool that can read this computer's credential files
is outside it. Google and Microsoft sign-ins stay read-only.

## Retention map

| Existing capability                                         | Owner after this change                                                          | Evidence                                                    |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Slack/Teams legacy list and additional-provider negotiation | Unchanged integration-context list                                               | Existing connection suite                                   |
| Token save/remove and linked-context reads                  | Unchanged integration-context feature and RPCs                                   | Existing connection/service/tool suites                     |
| App-only and Developer exclusion from host settings         | Session authorization; new operations require `daemon.manage` in both directions | `authorization.test.ts` and existing authorization suite    |
| Provider tool policy and original-caller egress             | Central ordinary catalog plus `agent-tools.ts` caller resolution                 | `tools.test.ts`, `catalog.test.ts`, `authorization.test.ts` |
| Owner credentials survive session cleanup                   | Encrypted credential store, while attempts/listeners are disposed                | `oauth/storage.test.ts`, `oauth/flow.test.ts`               |
| Host OAuth client setup without editing JSON                | `connections.oauth.client.save` writes `oauth-clients.json` from the sheet       | `service.test.ts`, `page.test.tsx`                          |
| Read-only provider content for agents                       | `connections_read` plus `oauth/adapters.ts`, `oauth/refresh.ts`                  | `tools.test.ts`, adapter suites, `refresh.test.ts`          |
| Connect without registering a client                        | Shipped IDs in `oauth/default-clients.ts`; `connections.oauth.token.save`        | `service.test.ts`, `page.test.tsx`                          |

Focused tests use disposable homes, synthetic credentials and real loopback HTTP
callbacks with mocked token endpoints. No real provider account, installed-client,
mixed-peer or release acceptance is established by these fixtures.

## Continuation verification (2026-10-31)

Commands below ran in `app/packages/server` with the prepared local binaries.
The complete run passed **146 tests in 10 files**, exit 0, in 13.84s:

```powershell
..\..\node_modules\.bin\vitest.cmd run src/features/connections/service-connections/service.test.ts src/features/connections/service-connections/oauth/storage.test.ts src/features/connections/service-connections/oauth/flow.test.ts src/features/connections/service-connections/oauth/exchange.test.ts src/features/connections/service-connections/authorization.test.ts src/features/connections/service-connections/tools.test.ts src/features/connections/integration-context/connections.test.ts src/features/connections/integration-context/service.test.ts src/features/connections/integration-context/tools.test.ts src/server/authorization/operation-permissions.test.ts --maxWorkers=1
..\..\node_modules\.bin\tsgo.cmd --noEmit -p tsconfig.server.typecheck.json
```

Server typecheck passed, exit 0, in 33.35s. A subsequent test-only strengthening of
`tools.test.ts` saves synthetic credentials before checking output redaction:
`..\..\node_modules\.bin\vitest.cmd run src/features/connections/service-connections/tools.test.ts --maxWorkers=1`
passed 1/1 in 2.02s. Unchanged production inputs retain the full run/typecheck evidence.

Final review added failed-bind cleanup and explicit missing-remote-principal denial.
The directly affected suites were rerun after those source changes:

```powershell
..\..\node_modules\.bin\vitest.cmd run src/features/connections/service-connections/authorization.test.ts src/features/connections/service-connections/oauth/flow.test.ts --maxWorkers=1
```

Both files passed **12/12 tests**, exit 0, in 6.39s. The preceding cleanup-only run
passed 10/10 in 5.64s. Existing full-run evidence is retained for unchanged suites.
Server typechecking was repeated for the final authority/cleanup inputs. The last
package-wide attempt is blocked by concurrent `cloud-runtime/workspace.ts` errors
(missing RuntimeState/assertImportReplacement/importFileHashes, argument count,
nullable state and unused helper); no Connections or Session diagnostic was emitted.
It exited 2 in 33.08s. See the ledger and
`output/connections-server-types-authority-final-20261031.log`; earlier successful
package checks are historical evidence for their earlier inputs.

The final feature plus operation-permissions typecheck **passed**, exit 0, in 33.40s:

```powershell
..\..\node_modules\.bin\tsgo.cmd --noEmit -p ../../../output/connections-scope.tsconfig.json
```

That retained config extends the server config, selects this feature and the operation
mapping, and uses the prepared app's typeRoots. Its first attempt accidentally used
repository-root Node 26 types because it lives under `output`, failing on the existing
terminal `path.PlatformPath` type. Selecting the server environment's existing Node 20
definitions fixed the check; no source shim, dependency install or ignored diagnostic
was introduced. Evidence: `output/connections-feature-types-node20-final-20261031.log`.

From `app`: `node_modules\.bin\oxfmt.cmd packages/server/src/features/connections/service-connections packages/server/src/server/session.ts packages/server/src/server/authorization/operation-permissions.ts`
formatted the changed server files. `node_modules\.bin\oxlint.cmd packages/server/src/features/connections/service-connections packages/server/src/server/authorization/operation-permissions.ts`
passed with zero warnings/errors (0.53s final run).

From `app/packages/desktop`: `..\..\node_modules\.bin\tsgo.cmd --noEmit -p tsconfig.json`
passed, exit 0, in 1.34s. From the repository root, `pnpm test:architecture` passed
11 checker tests, then stopped at three unrelated existing app public-entry violations:
`app-preview/use-preview-splash.ts` importing `subscriptions/upgrade` and
`subscriptions/preview-branding`, and `orchestrate/error-boundary.tsx` importing
`client-errors/lazy`. No service-connections edge was reported. Exit 1, 10.53s;
later chained billing/protocol checks were not reached. No policy was changed.

Evidence: `output/connections-server-final-20261031.log`,
`output/connections-tool-final-20261031.log`,
`output/connections-server-types-20261031.log` (empty successful output),
`output/connections-desktop-types-20261031.log` (empty successful output), and
`output/connections-architecture-20261031.log`. Initial check attempts and their
input changes are also retained in `docs/releases/release-test-ledger.md`.
The last affected run is `output/connections-authority-oauth-final-20261031.log`.

## Central registration completion (2026-10-31)

The central ordinary catalog now registers `connections_get_context`, and
`bootstrap.ts` injects `createServiceConnectionToolPort` with live agent lookup,
principal revalidation and workspace/project placement capture. From
`app/packages/server`:

```powershell
..\..\node_modules\.bin\vitest.cmd run src/features/connections/service-connections src/features/agent-session/agent-capabilities/catalog.test.ts src/server/authorization/operation-permissions.test.ts --maxWorkers=1
..\..\node_modules\.bin\vitest.cmd run src/server/authorization --maxWorkers=1
..\..\node_modules\.bin\tsgo.cmd --noEmit -p tsconfig.server.typecheck.json
```

Typecheck passed, exit 0. The authorization directory passed 88/88 tests in 7 files,
including the every-operation mapping check. The first run passed 8 files and 98 tests
with 1 failure: the pre-existing `agent-capabilities/catalog.test.ts` inventory equality,
where `send_file_to_computer` is registered by commit 55826edd3 but is absent from
`skills/amble/references/tool-index.json`. Its Connections assertions passed. This is not
established installed-client, real-provider or mixed-peer acceptance.
