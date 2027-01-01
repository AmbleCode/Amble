# Credential pool

The credential pool (portions Copyright (c) 2025 Nous Research, MIT): several accounts or keys per
provider, ordered rotation, benches, a `dead` state, and OAuth refresh. Owner decision 2026-11-25
([ADR-0208](../../../../../../docs/adr/0208-hermes-credential-pool.md)): The
old retirement of subscription-login handling (ADR-0097 decision 1) and the API-keys-only
Connections decision no longer apply to the pool.

## What it holds

One owner-only file, `credential-pool.json`, in the host home, in this shape:
`credential_pool.<provider>[]`, `credential_pool_strategies`, `suppressed_sources` and
`auth.adopt_external_logins`. An entry has its own `accessToken` and `refreshToken`, priority,
status (`ok`, `exhausted`, `dead`), `exhaustedUntil`, per-model cooldowns, a request count, a
source, a non-secret account fingerprint and an optional `connectionId`.

Borrowed rows (`env:*` and the shared `claude_code` login) persist metadata only. Their token is
read from its owner on demand.

## Pieces

| File                                      | What it does                                                                                                                                                                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pool.ts`                                 | `CredentialPool`: strategies (`fill_first`, `round_robin`, `least_used`, `random`), `peek`/`select`/`commit`, leases, `markFailure`, `resetStatus`, `add_entry`, `move_entry`, sticky removal.             |
| `seed.ts`                                 | `load_pool` seeding: Claude Code login (borrowed), Codex CLI tokens (copied), numbered env keys, pruning stale seeded rows.                                                                                |
| `external-credentials.ts`                 | `read_claude_code_credentials`, `_write_claude_code_credentials`, `_import_codex_cli_tokens`.                                                                                                              |
| `claude-code-lock.ts`                     | Amble addition: Claude Code's own refresh and credential-write locks.                                                                                                                                      |
| `account-room.ts`                         | Amble addition: how much of its limits each sign-in has left, for where a new chat starts.                                                                                                                 |
| `claude-keychain.ts`                      | Claude Code's macOS Keychain item: read only after the person allows the copy.                                                                                                                             |
| `oauth.ts`                                | Token endpoints, client ids and error rules; Anthropic PKCE and Codex device-code login for `auth add`; JWT identity.                                                                                      |
| `refresh.ts`                              | `_refresh_entry`: lock, adopt a peer's rotation, POST, write back; terminal grants become `dead`; Codex 429 on the token endpoint only benches.                                                            |
| `file-lock.ts`                            | `_auth_store_lock`.                                                                                                                                                                                        |
| `hermes-import.ts`                        | Reads `~/.hermes/auth.json` and `config.yaml` strategies. Amble never writes them.                                                                                                                         |
| `reconcile.ts`                            | Amble addition: mirrors saved connections that have no pool entry.                                                                                                                                         |
| `ranking.ts`                              | Amble addition: the pool's order and strategy applied to a failover's candidates.                                                                                                                          |
| `failure-policy.ts`                       | `mark_exhausted_and_rotate` and `recover_with_credential_pool`. Re-exported by `server/agent/providers/account-switching/index.ts` for Amble Routing's import guard.                                       |
| `host.ts`, `session-port.ts`, `bridge.ts` | The host and session call sites, kept here so core files hold only a call: `createCredentialPool` for bootstrap, `CredentialPoolSessionPort` for `server/session.ts`, `PoolConnectionBridge` for failover. |

## Failure routes

A connection's first 429 retries it once, then it rotates (1 h). 402 and "usage limit reached"
rotate at once. A 401 on a login refreshes first, then rotates (5 min). `invalid_grant`,
`refresh_token_reused`, revoked and suspended grants are `dead`. Model entitlement, Anthropic's
generic 429 and a usage-window 402 bench only that model. A rejected Claude plan window rotates at
once: an account-wide window (`five_hour`, `seven_day`) benches the credential even for that generic
429, and a model-family window (`seven_day_opus`, "your Opus limit") benches only the model. An
aggregator's upstream throttle never rotates. A sole credential benches for 60 s. Automatic failover (`agent-account-switch`) and
Amble Routing follow it. Routing does not retry the same entry on a first 429; it switches first.

## Claude Code's shared sign-in

Claude Code's refresh token works once. Refreshing it holds Claude Code's own locks
(`claude-code-lock.ts`, read from Claude Code 2.1.332), taken in its order:

1. `<configDir>/.oauth_refresh.lock`, then the older `<configDir>.lock`, for the whole refresh
   (stale after 60 s, touched every 5 s).
2. `<configDir>/.storage-write.lock` around the write of `.credentials.json` (stale after 15 s).

The third lock alone would not prevent two refreshes. The credential file is read only once the
first two are held, so a rotation Claude Code just made is adopted. When Claude Code keeps them
past the wait, nothing is sent and nothing is benched. A sign-in that changed while the request was
out is kept. If the write lock cannot be had after 20 s the new tokens are written anyway, because
losing them would sign the person out.

- The file is replaced in one step (a private temporary file, then a rename). On macOS and Linux
  this also leaves its folder open to its owner only.
- A file that cannot be read or parsed is never written over, and is not a sign-out: the account,
  its connection and the chat's session files stay. Only a missing file, or one with no Claude
  sign-in in it, signs out.
- Tokens the endpoint has already issued are kept in memory until the file takes them or holds a
  newer sign-in. The host tries again on its next pass, even with adoption switched off since. They
  are lost if the host stops first, and Claude Code then needs signing in again.
- The host logs `CREDENTIAL_POOL_CLAUDE_LOGIN_UNREADABLE` or
  `CREDENTIAL_POOL_CLAUDE_LOGIN_UNSAVED` for these
  ([ADR-0391](../../../../../../../docs/adr/0391-claude-sign-in-diagnostic-codes.md)).

`<configDir>` follows `CLAUDE_SECURESTORAGE_CONFIG_DIR`,
then `CLAUDE_CONFIG_DIR`, then `~/.claude`.

**macOS Keychain.** Claude Code keeps its sign-in there, in the item `Claude Code-credentials`
(plus `-` and eight characters of the folder's SHA-256 for a named folder). Using it **copies its
short-lived access token into a private file** (`.credentials.json`, readable by the user only) in
the pool's account folder, `<host home>/claude-accounts/cli-account-pool-<id>/`. The owner approved
this new location on 2026-11-29, on condition that the person is warned first
([ADR-0392](../../../../../../../docs/adr/0392-keychain-sign-in-copy-approval.md)).

- The app shows the warning and sends `set-adopt` with `allowKeychainCopy`. Until then the host
  asks only whether the item exists, which reads no secret, and copies nothing. An older app cannot
  allow it. Turning adoption off removes the account, its login file and the approval.
- The refresh token is never used or copied, and the item is never written. When the copy expires,
  it works again after Claude Code has renewed its sign-in.
- With both a file and the item, the one still valid is used, else the later expiry. The
  file is renewed only when the item was read and holds a different refresh token, or is not there.
- A read that fails (locked, denied, timed out) is not a sign-out: nothing is removed or renewed.
  Only "item not found" with no file signs out.
- `/usr/bin/security` runs off the request path, at most once a minute, and again before a refresh
  and after an approval.
- Not run on a Mac. **Before any Mac release, test on a real Mac that `security` exits with 44 only
  when the item does not exist** (and with something else when it is locked or access is denied).
  A wrong reading would sign the account out and delete its folder.

**Windows Credential Manager.** Claude Code 2.1.332 can keep the sign-in there, behind its own
feature flag or `CLAUDE_CODE_FORCE_WINDOWS_CREDMAN=1`. The flag was off on the computer checked on
2026-11-29 and every sign-in was a file, so the pool does not read Credential Manager. If Claude
Code turns it on, the file disappears and the pool will not see that sign-in.

## Most room

When a client lists the pool (a new chat opening does), the host asks each sign-in's vendor how much
of its limits is left, using the readers in `services/quota-fetcher` pointed at that account's own
login folder. `startOrder` then puts the account with the most room first and full accounts last.
Room is what is left under the tighter of the session and weekly limits; model and code review
windows are ignored.

- Only for providers left on the default strategy (`fill_first`). A chosen rotation is not changed.
- Only when two or more of a provider's sign-ins could serve. Benched, dead and disabled ones are
  not asked.
- At most one request per account in five minutes. A list waits up to 4 s; a later answer serves
  the next one.
- An account whose usage cannot be read keeps its saved place. With nothing readable the order is
  the saved one.
- A chat with its own account order keeps it. Failover order and Amble Routing are unchanged. An
  agent created with a named connection starts on that connection.

## Switching cap

One request tries each account once. Across requests, `agent-account-switch/switch-loop-guard.ts`
stops a chat after four automatic account changes in ten minutes, for Automatic switching and Amble
Routing. A routed chat's return to the top at the start of a request counts too; over the cap it
stays where it is. Another entry on the same account does not count. A change to an account not yet
used in that time is still allowed, so a long list finishes its first pass. The chat gets `AGENT_KEY_FAILOVER_LOOP` with the time it can switch again, and Auto
Restart is asked to continue it no earlier than that. A completed reply, or turning Automatic
switching off or on, starts the count again. The count is in memory.

A chat whose background work keeps its runtime busy still does not switch.

## One account, one record (ADR-0341)

The pool entry is the account. A saved connection is either projected from it or mirrored by it.

- **Order:** a chat's own `lyre.keys.order` wins. Otherwise failover walks the pool's order and
  strategy. With sign-ins and keys in different pool providers, sign-ins come first. A new chat
  starts from `startOrder` in each snapshot: the same order, with accounts that cannot serve now
  moved to the end.
- **Benches:** stored on the entry for projected and mirrored connections, so **Reset status** and a
  restart apply to what switching sees. A completed turn counts a use and clears a transient bench.
- **Remove:** from the pool, it also removes the saved connection and refuses while an agent uses a
  signed-in account. From a saved list, it also removes the entry.
- **Off:** a connection the person disabled stays off. One the pool disabled because the entry is
  dead comes back on reset (`heldOff` on the entry).
- **Recovery:** verifying an account or replacing its key resets the entry. A replaced key on a
  pool-made saved key is copied to the entry, or the next projection would restore the old one.

`session-port.ts` `providerKeysApplied` carries `provider.keys` changes to the pool, and lists a
newly saved connection at once. Snapshots carry each entry's saved connection (`connection`, with
`describesConnections`), so the app shows one list. Amble Routing reads `cooling` and records its
benches with `recordBench` for connections the pool holds.

## Host and launch

`runtime.ts` (`CredentialPoolRuntime`) is opened by `server/bootstrap.ts` and disposed on stop. Each
pass, every 60 s: reload the file, seed and prune (`seed.ts`), mirror saved keys and native
accounts that have no entry (`reconcile.ts`), refresh any OAuth login with under five minutes
left (`refresh.ts`), then project (`projection.ts`).

Projection is the launch step. Amble runs vendor CLIs, so an entry becomes a saved connection the
existing switching, quota and model discovery already understand:

- OAuth login: a private native home `<paseoHome>/<claude|codex>-accounts/cli-account-pool-<id>` with
  `.credentials.json` (Claude) or `auth.json` and `config.toml` (Codex), shown as a `cli-account-*`
  profile. A dead login is switched off.
- API key: a `direct-key-pool-<id>` saved key, inactive until verified like every saved key.
- A removed entry removes its profile and its login file. The chats the CLI wrote in the folder stay.
- **Sign in again** keeps the old login while a conversation, schedule, Bot, profile or setting
  names it (`references.ts`).
- A profile carries only the `params` markers that `provider-registry.ts` strips before an agent
  adapter sees them. Adapters reject unknown settings and the host then refuses to save the
  profile, which a fake config store in a test will not show.

A projected home never gets a refresh token. The pool is the only refresher, so the CLI
cannot rotate a single-use grant behind it. Codex's `auth.json` carries an empty `refresh_token`.
Verified 2026-11-25 with Codex CLI 0.159.2 and a real ChatGPT login: the device sign-in added
the entry, `codex login status` reported it logged in, and `codex exec` answered a request.

## Design notes

- Amble launches vendor CLIs and does not make the model call itself, hence projection.
- A new chat on `fill_first` starts on the account with the most room (see Most room), and Claude
  Code's own locks are taken for its shared sign-in.
- `claude_code` is refreshed in place in Claude Code's file, so both tools keep
  working. Codex CLI tokens are copied; the CLI's own file is never written.
- The plan window is read from the failure text (the claim a provider body or the Claude SDK names,
  or Claude's limit sentence). The `anthropic-ratelimit-unified-*` response headers are not read,
  which the vendor CLIs Amble launches do not pass on.
- Bots may answer other people through a pooled login. ADR-0128 already lifted the old block (ADR-0097 decisions 3 and 4); nothing in the pool restricts it.
- Only providers with a saved-key source or a native CLI (`anthropic`, `openai-codex`, and the
  saved-key sources) project. Other pool providers stay in the pool unprojected.

## RPC

`provider.pool.request` / `provider.pool.response` (`packages/protocol/src/credential-pool.ts`),
permission `daemon.manage`, advertised as `server_info.features.credentialPool`. `service.ts`
executes the operations: `list`, `add-key`, `login-start` and `login-finish` (Anthropic PKCE with a
pasted code, Codex device code polled by the client), `remove`, `move`, `reset`, `refresh`,
`set-strategy`, `set-adopt` and `import-hermes` (preview or apply; the app stopped offering it on
2026-11-27, and the operation stays for clients one release back). Every response carries the full
metadata snapshot. Responses never carry a stored token.

A login is named with its account email unless the person gives a name (ADR-0344). Anthropic
access tokens are not JWTs, so the email comes from `account.email_address` in the token exchange,
else `GET /api/oauth/profile` with the login's own token, as Claude Code reads it; Codex reads it
from the ID token. Without one the name is `Claude login`, `Claude login 2`, and so on. Each pass
fills the email in once per host run for entries still carrying that generic name, never replacing
a chosen one. The email is account data: it is never logged. `profileFetch` keeps the request
injectable. The client call is
`client.providerPool(input)`. Sessions recheck the owner's authority before executing and before
sending the response.

## Failover bridge

`bridge.ts` (`PoolConnectionBridge`, implemented by `CredentialPoolRuntime`) joins the account-switching
coordinator to the pool for connections the pool projected. The coordinator asks the bridge for the entry's
service, so Anthropic's per-model 429 rule applies to pooled logins. A 401 on a pooled login refreshes it at
once and retries once on the same connection; a failed refresh, or a second 401, rotates. Every
bench the coordinator records on such a connection, including `dead` and model-scoped ones, is
saved on the pool entry, and a dead login is switched off immediately. A mirrored login has no
tokens here, so its CLI owns the refresh. Connections the pool does not hold are untouched.

## Not built yet

- Providers with no saved-key source or native CLI stay in the pool unprojected.
- The projected Codex `auth.json` carries `refresh_token: ""`. Codex CLI 0.159.2 reports it as
  logged in (`codex login status`) and rejects the file when the field is missing. A real model
  request through it succeeded on 2026-11-25.
- `ProviderKeyHealth` still holds in-memory cooldowns for connections the pool does not hold.
