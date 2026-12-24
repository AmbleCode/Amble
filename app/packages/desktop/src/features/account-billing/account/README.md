# Desktop account prerequisites

> Hosted voice was removed in 0.2.7. Passages here about voice leases or the voice human check are history.

## Restoring account computers

`host-admission.ts` composes the existing authenticated directory reader with the
account controller's generation/signal. Main requires an exact live directory offer
before the existing remote-owner enrollment transport receives a bearer. A saved
protected key mismatch is withheld there too. The operation uses the existing signed
host admission and protected owner store; renderer replies contain routing metadata
and display label only. Account/host/URL substitution cannot broaden that capability.

Sign-out, replacement, directory removal/expiry and disposal retire captured admissions.
The account enrollment request has a disposed 30-second deadline; unused-grant cleanup
has its own five-second best-effort bound. The directory retains
its existing 15-second timeout and response bounds. Stale successful replies are refused
and best-effort revoked without saving. A protected-record recheck also refuses to
overwrite a manual pairing committed while enrollment was pending. Previous peers and local use
keep their existing owners. No new IPC/wire method, account store or backend deployment
is required. See repository-root `docs/implementation/experience-account-restore-20261016.md`
for the retention map, validation attempts and runtime acceptance limits.

The first public `status` shares Main's initial credential restore for at most
30 seconds. A slow restore reports unavailable rather than provisional sign-out;
later polls stay local and observe that same operation. Explicit sign-out and
disposal release the wait through the existing account lifetime. This prevents
startup status from erasing a returning account's saved unsent drafts.

## Conditional bot-check status: 2026-10-07

`verification-handler.ts` supplies optional read-only
`amble:account:verificationRequired`. Trusted frame checks precede identity and
dispatch. Main reads only its authenticated `amble_voice_verification_status`
RPC, returns its boolean requirement and fences both success and failure to the
current account. The Supabase integration owns timeout/response bounds; no
renderer token, account selection, URL or proof is accepted. Account settings
uses the existing external browser opener for the required check. The IPC is
removed with the account owner. See the
[correction record](../../../../../../docs/implementation/account-verification-button-20261007.md).

## Account hosted usage: 2026-10-05

`usage-handler.ts` supplies read-only `amble:account:usage`. Trusted frame checks
precede identity/dispatch. Main refreshes through the existing account owner,
uses its bearer at the fixed service origin, parses bounded public fields and
fences successful and failed replies to the live account generation. Renderers
cannot supply accounts, hosts, URLs or limits. See the
[implementation record](../../../../../../docs/implementation/account-metered-usage-20261005.md).

## Account pairings survive normal app exit: 2026-10-03

`host-binding.ts` stops local binding work and detaches account-disposal listeners on
normal desktop shutdown. It does not send `/clear`: that existing local-owner operation
also permanently revokes account-enrolled pairings. If the daemon remains running, its
verified ownership lease expires within the server-declared deadline (ten minutes on the
current service, 90 seconds on a previous one); daemon shutdown
and startup clear transient ownership without revoking pairings.

Explicit sign-out, account replacement and deletion retain their existing conditional
clear and revocation behavior. Shutdown still drains revocation already requested by
those actions. No endpoint, proof, credential or pairing-store schema changes. Previously
revoked grants remain revoked and require fresh pairing. See the
[fix and validation record](../../../../../../docs/implementation/account-pairing-shutdown-20261003.md).

## Account switching preserves billing identity: 2026-09-30

Each verified account now retains its own billing host UUID in the encrypted
`account-host-identities.enc` sidecar. The legacy `account-session.enc` still
contains exactly `hostId`, `projectUrl` and optional `refreshToken`, so previous
releases can read the currently selected session. Neither file changes the daemon
identity, saved pairing keys, projects or drafts.

After Auth verifies `/user`, the trusted controller resolves its host UUID through
the authenticated `amble_account_host_ownership` RPC. Owned and unclaimed local
candidates can be retained; a foreign UUID is never transferred. The existing
claim and capacity checks remain authoritative. Old signed-out profiles and
already affected sessions preserve their original UUID as a migration candidate,
allowing its original account to recover it later. The map is saved before the
legacy session is replaced; an interrupted second write is reconciled on restart.
Unverified tokens, stale responses, storage failures and unavailable ownership
checks cannot expose connected host authority. The bounded map fails explicitly
at 64 retained identities rather than discarding an account's association.

Apply `supabase/account-host-ownership.sql` before shipping this desktop change.
It adds only classification functions, retains account/session checks, and does
not reassign hosts or alter subscriptions, pairings or leases. If both local
records have lost a historical UUID, this migration cannot identify the correct
device from arbitrary account hosts. An older binary can still reproduce its own
account-switching defect; compatible storage does not repair old executable code.

Retention: sign-in, refresh, sign-out and restart stay with `AccountController`;
encrypted files stay with the existing profile/encryption owner; claim admission
and subscription ownership stay with Supabase. The focused tests cover A → B → A,
both restart directions, legacy and affected-session migration, foreign/owned/
unclaimed IDs, failed writes, superseded responses, encryption and strict legacy
readback. `scripts/test-account-host-ownership-sql.mjs` tests the additive migration
with real in-memory PostgreSQL, including anonymous, revoked, mismatched,
suspended and capacity denial. Deployed-service and installed acceptance remain
separate release gates.

## Recovering an issued session after an identity lookup outage: 2026-09-22

The fixed Supabase token endpoint can issue or rotate a refresh token before the
separate `/auth/v1/user` identity check finishes. A temporary failure in that second
request previously discarded the issued token. A rotated token could then be unusable
on the next attempt, leaving the desktop account unavailable until another sign-in.

Main now saves a structurally valid, Auth-issued refresh token in the existing encrypted
account store before the identity check for password, email-code, provider and refresh
exchanges. It does not report a connected account, authorize a host, or expose a token
to the renderer until `/user` confirms the identity. Refresh retries with the saved
token after a temporary lookup failure. Explicit sign-out still clears it. Focused
Auth-client and controller tests cover both rotation and first sign-in recovery;
installed-app and live-service acceptance remain separate.

## Desktop password sign-in: 2026-09-20

Settings now offers **Use a password instead** on desktop, the same bounded password
flow native already had. A trusted main-frame channel, `amble:account:password`, accepts
only `{ email, password }` (bounded email shape, password up to 1024 characters) and
delegates to `AccountController.signInWithPassword`, which exchanges the grant at the
fixed Supabase `/auth/v1/token?grant_type=password` endpoint through the existing
hardened auth client. The refresh token is committed by the same serialized storage
path as every other method; the password itself is never persisted, returned in status
or written to logs.

Supabase's machine `error_code` maps to bounded account codes: wrong credentials and
unknown accounts both become `ACCOUNT_PASSWORD_INCORRECT`, an unconfirmed email
`ACCOUNT_EMAIL_UNCONFIRMED`, a missing password `ACCOUNT_PASSWORD_NOT_SET`, throttling
`ACCOUNT_RATE_LIMITED`. A refusal without a recognised code falls back to
`ACCOUNT_PASSWORD_INCORRECT`, `ACCOUNT_RATE_LIMITED` or `ACCOUNT_UNAVAILABLE` by HTTP
status. A successful sign-in runs the same directory/entitlement resync as an
email-code sign-in, so no cloud lease waits for the background poll. The sandbox
preload exposes the call beside `request`; a preload that predates it leaves the
email-code method alone.

Focused `auth-client`, `controller`, `handlers`, `mount`, renderer-runtime and UI tests
pass. This is source/fixture evidence: a packaged sign-in, live Supabase password grant
and OS-keychain-backed session acceptance were not run.

## Sign-in browser returns to Amble: 2026-09-20

The provider sign-in browser used to end on plain text telling the user to return to
Amble on their own. The loopback receiver's success response is now a fixed return page:
`browser-flow.ts` serves one static document with no interpolated input, attempts the
account-return deep link by script, and keeps an "Open Amble" anchor as the manual
fallback for browsers that refuse an automatic external-protocol navigation. The page
still carries no callback, code or credential, keeps `no-store` and `no-referrer`, and
adds `X-Content-Type-Options: nosniff`.

The page says Amble is **checking** sign-in because receiving the authorization code is
not the same as exchanging it and confirming the account. A mismatched or replayed
callback receives a generic denial; cancellation or expiry closes the temporary
receiver. The fixed app link can only raise the window and cannot create a session.

Amble accepts only the bounded `amble://account#signed-in` (or
`amble-foundation://account#signed-in`) link in `account-deep-link.ts`; it carries no
payload and only raises the app window. `main.ts` routes it from `open-url` and
`second-instance`, queues it when the app is still booting, and treats it as a GUI launch
request. `DesktopWindowOwner.focusPrimary()` restores, shows and focuses a running window,
or opens the primary window when none exists.

The same return happens without the link when the provider request resolves:
`createAccountHandler` calls `onProviderSignedIn` only for a `signInWithProvider` result
whose phase is `connected`, and the mount raises the window through it (macOS
`app.focus({ steal: true })`). Cancelled, failed and emailed-code sign-ins never raise it.
Focused suites: `account-deep-link`, `browser-flow`, `desktop-window-owner` and the new
`handlers` case (17 tests) passed at the time of that change. The packaging config
declares both Amble schemes for the macOS and Windows installers, and the update config
inherits it. These are source/fixture checks: a packaged browser return, live provider
configuration and installed-app acceptance still require separate verification.

## Secure-storage retry: 2026-09-14

`electron-encryption.ts` adapts Electron 44's asynchronous macOS safeStorage APIs
for both the account-session and deletion-receipt vaults. Main no longer performs
their Keychain work synchronously. Existing file schemas, serialized atomic writes,
unreadable-record refusal and Windows/Linux protection (including basic_text denial)
are preserved; no plaintext fallback, OS-key reset or profile migration is added.
An explicit successful Retry with no saved refresh token now clears stale unavailable
status, while preserving an in-progress email/browser sign-in.

All provider methods still require secure storage before opening a browser. Signing
identity changes can require the user's macOS Keychain approval; source tests cannot
grant that permission. The owner completed the pending Keychain ACL save, but the
running 0.1.2 process still failed Retry/provider startup. A rebuilt/relaunched app
and actual OAuth/restore/sign-out acceptance remain required. See the
[checkpoint](../../../../../../../docs/implementation/signed-out-voice-20260914.md).

## Managed voice renewal: 2026-09-14

`managed-voice.ts` composes existing account-generation and exact billing-host
authorization with the fixed Supabase voice integration. Account JWTs remain in
Main. Only a short-lived voice bearer and its non-secret identity envelope are
delivered to the daemon through local-owner IPC.

Voice renewal runs the existing admission sync before issuance. The signed-in host
lease renews at half of the server-declared deadline (about five minutes on the
current ten-minute lease, 45 seconds against a previous 90-second service), so
voice admits against a live lease without a duplicate claim. Issuance and revocation
use the authenticated `amble_voice_issue` / `amble_voice_revoke` RPCs; the Edge route
remains the fallback for a missing function (ADR 0190). Status UI reads stay local.
Missing configuration and failed renewal never extend a lease. Same-owner/host
predecessors live only through their original expiry to finish submitted audio.
Sign-out, account replacement, deletion cleanup and quit conditionally clear and
revoke all captured leases; late responses cannot install into a new generation.

Free receives five minutes per account per UTC day; Pro is determined by the exact
host's verified license. Source tests do not activate billing or create reviewer
entitlements. See the server's `features/voice/managed-voice/README.md` for enforcement.

## Retrying account registration

Binding and directory publication share `retry-delay.ts`. Attempts count against a registration
limit shared by all of the account's computers, so consecutive service failures wait 15 s, then
double with jitter up to 5 minutes; `ACCOUNT_ACCESS_BUSY` starts at about a minute. Success resets
the count. A local daemon that is not answering stays at 15 s. A forced binding sync (a user's
account action) still tries at once; a forced publication does not skip a failure backoff.

## Host directory publication: 2026-09-12 (default-on 2026-09-16)

`directory-sync.ts` publishes metadata only after the local daemon proves its current
account binding and key possession. The Supabase integration owns the fixed, bounded
service transport; access tokens stay in Main. Main publishes by default: an unset
`AMBLE_HOST_DIRECTORY_ENABLED` enables discovery, and an explicit `false`/`0` is the
operator kill switch mirrored by the Supabase function. The service still requires
verified migrations and valid public/admin keys, and fails closed on auth errors. A
directory row never enrolls a client or changes a pairing/grant. With the kill switch
set, the client reports discovery as unavailable rather than a configuration error.

Publication follows each background binding check, including early renewal. It does
not hold account status, entitlement refresh or sign-out. Sign-out captures a bounded
conditional withdrawal before retiring credentials; deletion cleanup affects only the
matching current account generation. Quit starts withdrawal before disposing Auth.
Withdrawal is best effort; original expiry and backend live-session checks bound failure.

`begin` stays on the Edge service because it seals the challenge to the daemon's
public key. `commit`, `withdraw` and `list` use their authenticated RPCs first, with
the Edge route as the cached fallback for a missing function (ADR 0190); denials and
malformed responses never fall back. The same proof, session, quota and lease checks
run in SQL.

The publisher/transport, Main scheduling/IPC tests, desktop types and independent
source reviews pass. Client discovery, actual permission restoration, identity linking,
configured service acceptance and installed/physical checks remain separate work.

## Account deletion source: 2026-09-12

The existing account mount composes the main-only deletion controller, private Supabase
adapter and encrypted `account-deletion-receipts.enc` store. Trusted main-frame
authorization precedes request parsing. Renderer input contains only prepare/request/
status and explicit current-policy confirmation; user IDs, tokens and receipt secrets
remain behind the main boundary. Review snapshots retain only identity/generation.
The existing account controller supplies authentication and matching-session cleanup.

The selected profile and Supabase project scope the bounded receipt vault. Unavailable
OS encryption, Linux `basic_text`, corrupt/oversized/linked files and failed atomic writes
fail closed. A receipt is persisted before requesting deletion, survives ambiguous
transport failures and supports phase-only status after sign-out. Completed status
clears only matching local credentials, preserving later sign-ins and manual pairings.

The server persists a deletion job, freezes cloud admission, settles the configured
Stripe disposition, preserves only configured retention exceptions and confirms Auth
absence before returning completed. Apple/Google store cancellation is separate and
does not block requesting deletion. Pending checkout expiry or a failed billing/Auth
operation leaves processing pending/retryable. Finite raw purchase references are
backed by permanent source-digest denial to prevent cross-account receipt replay.

Enablement still requires explicit retention/backup policy and Stripe disposition,
service/worker configuration, deployed migrations and processor scheduling. Local
service, encrypted-file fixtures, controller/IPC tests and isolated PostgreSQL checks
do not prove live cancellation/deletion, OS keychain acceptance, actual two-connection
races, a public web request page or a signed/installed release.

## Supabase request costs: 2026-10-13

The directory transport now reads `amble_host_directory_list` through PostgREST,
retaining account/session/proof checks in the existing database owner. Missing
older RPCs retain the authenticated Edge route with a thirty-minute capability
recheck; denial and malformed responses never trigger fallback. The reader's
coalescing, expiry, account fencing and discovery cadence are unchanged.

Voice lease renewal stays prompt. Expired predecessor cleanup skips cloud revoke
only after both its declared expiry and ninety monotonic seconds since receipt;
live retirement still clears and revokes immediately. The daemon tracks admitted
source demand, refreshes before first input and keeps active revocation checks.
Scope, source checks and rollout limits:
`docs/implementation/supabase-cost-reduction-20261013.md` at repository root.

## Staggered background requests

Account Settings status reads are local; its screen-local refresh does not call Supabase.
The shared app-wide status poll is 60 seconds and wakes on session and foreground events.
One completion-scheduled background task renews credentials only when needed. A signed-in
host renews the `amble_server_connection` claim before the server-declared deadline, at
50–70% of the remaining lease: about five minutes on the current ten-minute lease, and
45–63 seconds against a previous 90-second service. That row is what
`amble_mobile_owned_hosts` reads, so a heartbeat that outlives the row would make the
host read as unsigned-in and a store purchase for it
would be refused (`STORE_HOST_NOT_SIGNED_IN`). A signed-out client has no row to keep
alive and polls every 5–10 minutes. Paid leases renew before their existing expiry as
described below. Overlapping entitlement requests share one RPC.
After a previously verified membership ends, a healthy Free reply still clears
access immediately. The same account briefly rechecks every 1–3 seconds for at
most two minutes from that membership's original end, then resumes the normal
heartbeat. Free replies cannot extend this deadline. Early revocation, account
changes and authorization/invalid-response failures retire the recovery context.
See the [source checkpoint](../../../../../../docs/implementation/desktop-renewal-recovery-20261013.md).
Cloud failures back off from roughly one minute to at most fifteen minutes. A transport
outage preserves only the same account's already-verified lease through its original
lease or membership expiry; it never extends access. Invalid responses, authorization
rejection, account changes and sign-out clear paid access immediately.

Explicit account actions, including Retry and sign-out, bypass the background wait.
A purchase or plan change made on another device is observed at the next host check,
within about a minute; use Refresh in the host's Account settings to check immediately.
No new push channel or longer server lease is implied. Token refresh is separately
scheduled before its expiry, even when the entitlement check is up to a minute away.
Quit cancels future work.
These changes are local source only until rebuilt; no Supabase migration is required.

## Remote preview entitlement

The main-process mount refreshes the existing authenticated `amble_server_connection`
RPC and delivers only its validated Premium lease to the host's IPC-only preview router.
Account tokens and raw billing responses stay in main. The host expires permission
within 120 seconds even if main cannot deliver a clear; the current cloud RPC grants
ten minutes (a previous service granted 90 seconds). Background renewal uses 50–70% of
the remaining lease or membership duration (normally about five minutes on a ten-minute
lease, 45–63 seconds against a previous service), with separate random timing on each
host. Sign-out and
invalid responses clear remote preview permission without deleting pairings or blocking
chat. Transport failure leaves an existing valid lease bounded by its original expiry.

This is source integration, not verified production billing activation. Checkout,
host-license provisioning, physical clients and numerical transfer quotas require
separate evidence. See the [entitlement checkpoint](../../../../../../../plans/v1-subscriptions/implementation/remote-preview-checkpoint.md).

## Settings mount source checkpoint: 2026-09-10

`registerAccountIpc` is now called after Electron readiness. It restores the selected
profile and schedules token renewal before expiry. Only the trusted application window's
main frame can invoke the bounded account handler. The sandbox preload exports that
handler without runtime imports beyond Electron; public status contains no tokens.
Settings exposes Apple, GitHub, Google, email-code sign-in, retry and sign-out through this
bridge. The owner-configured Apple provider uses the same trusted PKCE flow; see
[Apple setup](../../../../../../../docs/cloud/apple-sign-in.md) for current configuration and acceptance.

The mount uses the build's public `marketplace-public.json` Supabase URL/key.
`build-marketplace-config.cjs` accepts either complete public pair:
`SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY` or
`EXPO_PUBLIC_SUPABASE_URL`/`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. If both
are present, they must identify the same project and publishable key. Any explicit
public setting takes precedence over the repository `.env`; a partial, empty or
conflicting pair fails instead of mixing sources. Development launchers run the
script with `--from-root-env` after main compilation. Release builds do not
implicitly read a repository `.env`. With no public pair, the generated JSON is
`null` for deliberate local/offline use. An account-capable distribution still
needs a producer gate that verifies non-null config in its packaged artifact.
The running Desktop process was not rebuilt or restarted. Missing/invalid settings
leave account operations unavailable without storage or network work. Email templates
must expose the OTP code; this change does not configure or send email itself.
GitHub/Google use `browser-flow.ts`: an explicit sign-in creates a temporary receiver
on `127.0.0.1` with an OS-assigned port and a random `/account/callback/` path. It
opens only the configured project's Auth authorize URL, checks callback host/path/state,
returns no credentials in its browser response, and closes on completion/cancel/timeout.
Supabase must allow that loopback redirect pattern and have the selected providers
enabled. No dashboard configuration or provider request was made during implementation.
Magic-link and standalone browser login remain unmounted. Native has its separate
email-OTP adapter; mobile GitHub/Google remain disabled. Receiver/IPC/UI source tests
have subsequent evidence in `docs/releases/v1-readiness.md`; configured sign-in and
packaged acceptance remain separate.

Account restoration is not host/app reconnection. The new server account-access
decision captures owner versus user permissions. Its `AccountAccessStore` persists
host-scoped app identities and user associations, but trusted production writers,
verified account discovery and admission restoration are still unmounted. No live
sign-in or packaged result is claimed by this source checkpoint.

The lifecycle details below remain applicable; references to an unmounted controller
or missing Settings/IPC describe the previous checkpoint.

`index.ts` exposes protected account persistence, public account-status projection and the
account lifecycle controller used by the main-process mount. Importing or constructing it performs no I/O.
Explicit controller methods use the injected Auth client; an unconfigured controller does
no network, storage or browser work. The mounted entitlement adapter gates remote
preview separately from the account controller and local development authority.

The trusted desktop composition must supply its already selected userData directory,
validated Supabase project URL and Electron `safeStorage` after Electron readiness.
Unavailable encryption and Linux `basic_text` fail closed. Errors contain fixed codes and
messages, never filesystem paths, ciphertext, tokens or underlying exception causes.

`account-session.enc` retains the legacy `hostId`, `projectUrl`, optional `refreshToken`
plaintext schema under OS encryption. A missing file returns null; corrupt, oversized,
linked or differently scoped records are refused without replacement. No old profile is
searched or imported. Pairing stores and their keys remain separate. Token rotation and
sign-out writes preserve the caller's host identity; omit refreshToken to remove it.
Use one storage instance per selected profile. Its operations are serialized, writes use
an exclusive temporary file, file sync and same-directory atomic rename. Replacement
failure preserves the old record and removes only that operation's temporary file.
This provides process-interruption recovery, not a power-loss or hostile same-user OS
guarantee; directory ancestry and the selected profile belong to the existing trusted owner.

Public status identifies a signed-in user by validated Supabase `user.id`, never email or
provider identity. Email is optional display metadata. The projection accepts no arbitrary
provider message as display copy and exports no tokens or entitlement authority. Consumers
must pass authenticated server-validated user information; this function does not validate
a JWT or establish authentication merely by parsing a user ID.

## Auth client and lifecycle

The controller imports only the public `integrations/supabase/index.ts` entry. The client
uses one explicit hosted Supabase project origin and a public publishable/legacy anon key;
service-role and secret keys are rejected. Auth responses are limited to 64 KiB, requests
have a 10-second default timeout, redirects are refused and discarded bodies are cancelled,
including responses arriving after cancellation. Raw provider errors never reach status.
Token responses require bounded credentials and expiry and a matching stable user ID from
an authenticated `/user` request. Tokens and PKCE verifiers remain in the trusted owner.

`restore()` explicitly reads the selected profile and refreshes a saved session. `refresh()`
serializes rotations, skips a still-fresh token and refuses a changed user ID. Composition
must schedule refresh or invoke it before hosted operations; this module starts no timer.
Expired access never displays as connected. Session persistence must succeed before the
public connected state appears. Sign-out clears local memory immediately and queues removal
of the refresh token before requesting current-session logout. Disk-clear and remote-logout
failures remain distinguishable in public status; a failed disk clear needs explicit retry
before restart. A local sign-out cannot establish server revocation while Auth is unreachable.
Cancelled/stale responses cannot commit a new local identity; cancellation is not evidence
that a server never issued a session during an interrupted request. `dispose()` aborts
pending work and clears memory, retaining an already committed session for restart.

Email OTP uses `startEmail(email)` followed by `verifyEmail(token)`. Apple, Google and
GitHub use `signInWithProvider(provider)`; `signInWithMagicLink(email)` initiates email PKCE.
The configured Supabase email template determines whether the email exposes a link, a code,
or both. These methods do not configure templates, providers or redirect allowlists.

The injected trusted `TrustedAccountAuthFlow.prepare(signal)` must establish its receiver
before returning `{ redirectUrl, complete, dispose }`. Only HTTPS or literal-loopback HTTP
callback URLs without initial queries/fragments are supported here. The controller adds a
fresh nonce and PKCE challenge, then calls `complete({ redirectUrl, authorizationUrl?, signal })`.
For OAuth, the trusted adapter opens that constructed authorization URL; for magic links it
waits for the email callback. It must return the full callback URL and honor abort/disposal.
The controller checks exact origin/path/nonce, one authorization code, and no implicit tokens
or arbitrary callback parameters. Every prepared receiver is disposed, including late
preparation. The default attempt timeout is three minutes; verifiers are not persisted across
restart. No callback listener, browser launch implementation, scheme or IPC endpoint is mounted.

API conventions were checked against the official [Auth REST specification](https://github.com/supabase/auth/blob/master/openapi.yaml),
[email OTP reference](https://supabase.com/docs/reference/javascript/auth-signinwithotp),
[OTP verification reference](https://supabase.com/docs/reference/javascript/auth-verifyotp),
and [PKCE flow guide](https://supabase.com/docs/guides/auth/sessions/pkce-flow).

## Verification and remaining V1 work

Tests use temporary files and an injected AES-GCM fixture encryptor, not real user keys or
Electron's OS keychain. They cover legacy readback, refresh rotation/sign-out, malformed and
oversized records, project separation, encryption denial, failed atomic replacement,
serialized writes and public secret exclusion. OS keychain and installed-profile acceptance
remain separate, including Windows, macOS and Linux credential facilities.

Mocked-fetch and injected lifecycle tests additionally cover request/response bounds,
fixed-origin denial, streaming cleanup/timeouts, stable identity, OTP and all three OAuth
providers, magic-link PKCE, callback substitution, serialized refresh, cancellation during
network/persistence and sign-out followed immediately by a new attempt. These are local
protocol/lifecycle fixtures, not successful sign-ins against Supabase or an installed app.

Remaining implementation: trusted callback/browser adapter and refresh scheduling mounts,
identity linking/unlinking and recovery, membership client, narrow trusted main-frame IPC, sandbox preload, host bridge,
Settings account UI and public build configuration. Browser/mobile authentication adapters,
managed-relay authority, hosted account records and sponsored-trial gates also remain open.
Use feature public entries for the approved mounts; do not import legacy `@originai`
contracts into foundation or overlap the separately owned Cloud Save/GitHub implementation.

Never port the legacy account stream wrapper onto LAN admission: local projects, agents,
pairings, previews, history and diagnostics remain available without a cloud account, after
sign-out and during cloud failure. Hosted entitlements are a separate boundary.

Configured providers/callbacks, deployed Supabase schema/RLS/functions, real cross-account
revocation, Stripe checkout/portal/webhook acceptance and signed cross-client release tests
need independent evidence. These fixture tests establish none of those deployed capabilities.

## Sign-in method record

`account-sign-in-method.enc` remembers which method the account signed in with, for the account
card only. Sign-out and account deletion remove it; a removal that fails does not stop either.

## Device removal warning

The account status carries a `warning` when devices may still be paired after a sign-out,
deletion or switch: the computer reports an unfinished or unsaved removal, or a request to clear
a binding failed and the computer cannot confirm it. An unconfirmed warning lasts until an
account binds again, a later sign-out completes or the app restarts.

A real sign-out and an account deletion also send the computer an explicit sign-out request, which
removes account devices even when this run of the app never bound that account, or the computer
restarted since. Switching accounts, an expired session, cancelling a sign-in and quitting do
not send it.

An explicit sign-out sets `account-sign-out-pending`, an empty file in the profile, until the
computer completes it. A restart shows the unconfirmed warning and sends it again, and a
signed-out app retries with each background sync. No account binds before it is delivered; meanwhile a
signed-in account's status carries `awaitingSignOut` and the account card says it is waiting. A
computer that lacks the request does not block binding; the next successful binding ends the
flag and the warning. If the file cannot be written, the flag lasts for that run only.
