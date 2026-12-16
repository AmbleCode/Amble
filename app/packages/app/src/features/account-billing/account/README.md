# Optional account settings

## Fresh-install choice (2026-10-17)

The public `AccountSection` is shown directly by the optional first-launch
surface, followed by a separator, **or**, and **Continue without an account**.
Connected account status keeps the computer selector visible, with **Pair and
continue** for selected new computers or **Continue** when none need pairing.
Password, email, provider authentication, diagnostics, device account session and host discovery
retain their existing owners. While signed out, **Continue without an account**
remains available, including after an authentication failure. Opening the offer
starts no sign-in, purchase, provider installation or pairing action. The voluntary
walkthrough no longer repeats account setup; Settings Account and legacy account
returns remain reachable. See root `docs/implementation/first-launch-account-20261017.md`.

## Computer selector and continuation (2026-10-17)

The public `@/features/account-billing/account` entry exports `AccountComputerPickerHeader` and
`AccountComputerTile`, implemented in internal `computer-picker/`: a centered
**Select Computers To Pair With** heading with an icon refresh button on the
right, named **Refresh computers** for assistive technology. It replaces the
previous heading, normal explanatory paragraph and bottom refresh button.
`discovery.tsx` composes it internally; the hosted-browser Connect picker imports
the same public entry. Each consumer supplies its existing refresh callback and
busy state. The tile shares the platform icon, visible checkbox, checked state,
keyboard interaction and themed selection across both pickers. Both name a computer through
`reconcileDiscoveredHosts` (saved label, then the advertised name, never the server id) and draw
the icon chosen on this device before the platform mark. These components
own no discovery, account state or host admission.

The account selector remains shared by first-launch, Settings Account, retained
legacy account setup and authentication-required safety reporting. Loading,
empty, unavailable, offline, changed-key and pairing-failure feedback remain with
discovery, as do account-specific selection, expiry checks, hidden-panel polling
cleanup and the explicit pairing action. Refresh updates directory metadata; host
admission retains its existing authority. Selectable tiles show checked or empty
checkboxes, expose the checkbox role and checked state, and pause selection while
pairing.

First-launch supplies the optional `AccountPairingContinuation` contract through
`AccountSection` to discovery. Discovery uses its existing Pair operation before
continuing, keeps failures visible for retry and provides Continue when no new
computer needs pairing, including platforms without directory support. A
duplicate-submit guard and lifetime/generation fences retire late completion.
Settings supplies no continuation and retains its original Pair action. The
browser Connect picker also uses explicit checkbox selection followed by one
Pair and continue action; Continue closes it when nothing needs pairing.
The latest follow-up and verification scope are in root
`docs/implementation/first-launch-account-20261017.md`.

## Amble Free visibility: 2026-10-17

`session-ui/index.ts` exposes `useAccountSignedIn` for the shared model list. It
reads this device's account status without billing or subscription checks, shares
reads through the existing query owner, and pauses polling in hidden panels.
Account generation changes retire cached eligibility immediately; failed or late
status replies cannot keep the previous account's offer visible. The transport
entry `session/index.ts` remains separate from this React UI hook. This is a
presentation fact, not host authorization or a new account lifecycle owner.

## Sign-in field readability: 2026-10-15

Email and password placeholders use the current theme's muted foreground through
the existing Unistyles input wrapper, including Android where the platform default
can be dark on dark. Editing refs, email drafts, password masking/clearing, method
switching and authentication remain with their existing owners. Browser checks
cover both themes at phone and desktop widths; installed-device acceptance needs
an updated mobile bundle. See the repository-root
`docs/implementation/account-input-contrast-20261015.md` for validation evidence.

## Account comparison

Development runtimes offer **Compare account** in signed-in Account when normal
authenticated status contains a valid user UUID. The existing
`constants/platform.isDev` diagnostic gate leaves the comparison component
unmounted in official production desktop, browser, iOS and Android bundles:
no comparison control, rendered reference or comparison-triggered status read.
An explicit development package alone does not enable this diagnostic; a live
development runtime is required. Ordinary identity, sign-in, sign-out, verification,
discovery, billing and deletion keep their existing owners and behavior.

The opt-in development view displays a versioned SHA-256 reference
of that subject, with a fixed domain and canonical UUID casing. Desktop, browser
and native use the same pure byte-based implementation; no DOM, TextEncoder,
native module, new dependency, storage read or provider request is required.
Version1 hashes the UTF-8 bytes of `amble-account-reference:v1` followed by one
NUL byte and the lowercase UUID. It retains all256 SHA-256 bits as uppercase hex,
grouped in eight groups of eight characters after the `LYRE1` label. The helper
tests pin independently computed vectors using fabricated UUIDs.
Opening the view performs only an explicit normal `status` read; a failed read
does not disclose the cached identity retained by background polling. Replies are
fenced to bridge lifetime, account identity and mutation epoch. Mutation start,
owner/bridge replacement, hidden/retired panels and unmount retire the view and
discard pending replies. A fresh read discovering another account updates the
ordinary Account view but requires another explicit Compare action there.
The rendered disclosure key includes the mutation epoch, so even an immediately
rejected action whose busy states are batched closes an already-open reference.
Changing the account or signing out closes and retires the disclosure. Existing
status polling, sign-in, verification, discovery and native focus cleanup remain
with their owners. Missing/invalid subjects expose no comparison control.

The reference excludes email, raw subject UUID, session and credentials. It is a
stable pseudonymous identifier, not anonymous data, a login proof, a grant or a
subscription/host entitlement. Compare only subjects from the same authenticated
Amble account service; equality does not establish host UUID, daemon key, runtime
source, account generation, directory authority or paid benefits. A fixture owner
may derive the same reference locally in its approved context and retain only the
equality result. Physical acceptance requires a new reviewed source/artifact and
its own bounded device scope; previous artifacts do not acquire this capability.

## Human-check recovery: 2026-10-07

Signed-in Settings Account offers **Verify account** only when the authenticated
`lyre_voice_verification_status` RPC reports `required: true` for suspected bot
activity. `verificationRequired()` is an optional account bridge capability;
older bridges, ordinary accounts and unavailable/invalid reads hide the action.
The status read creates no challenge. Visible panels refresh every five seconds
and on browser focus; account changes fence stale replies and hidden panels stop
their reads. Successful verification removes the action on the next read.

The button uses the platform's external browser opener to open the fixed public
`https://lyrestudio.net/account/verify` page. It carries no account bearer, email,
audio or transcript. The browser signs into the same account and completes its
server-bound check. An opening failure supplies the URL and a bounded diagnostic.
Embedded account sign-in, discovery, pairing, billing, rewards and deletion keep
their existing owners. This link never starts provider setup or changes quota.
See root `docs/implementation/account-verification-20261007.md` for source
checks and deployment/installed acceptance limits. The button correction and
its local regression evidence are in
`docs/implementation/account-verification-button-20261007.md`.

## Hosted usage: 2026-10-05

Settings Account orders the Account card, membership/rewards, hosted usage, then
deletion. It composes hosted usage through the public `features/account-billing/account-usage`
entry. Authenticated account-wide Relay data/request units, estimated
video fallback, daily voice and paid-term AI percentages retain their metering
owners. Existing sign-in, pairing, rewards, billing and deletion controls remain.
See the [usage owner](../account-usage/README.md) for lifecycle and rollout evidence.

## Supabase discovery read costs: 2026-10-13

Browser and native readers compose the public `integrations/supabase` entry for
the fixed authenticated `lyre_host_directory_list` PostgREST RPC. Native uses
Expo's streaming fetch; response bounds, cancellation, generation fencing and
strict metadata projection remain. A genuine missing older RPC falls back to
the existing Edge service, with capability rechecks after thirty minutes. Auth,
rate and malformed-response failures remain unavailable without fallback.
The app-wide watcher uses a 60-second foreground baseline and stops while hidden;
focus, visibility, online and session changes read at once. A pairing action keeps a
bounded five-second burst, and the visible picker keeps its two-second cadence
(ADR 0190).
Production database/source checks and installed limits are in repository-root
`docs/implementation/supabase-cost-reduction-20261013.md`.

## Compute-aware passive discovery: 2026-10-03

`account-host-watch.tsx` composes `discovery-polling.ts` and its platform environment.
Startup retains an immediate read and the existing five-second cadence. After a
30-second warm-up, three consecutive foreground timer delays of at least 250 ms
change passive reads to every fifteen seconds. Three timely callbacks restore five
seconds. This measures local scheduling pressure, not network response time or a
device-model label. Hidden timer throttling does not count as compute pressure.

Foreground return resets the warm-up and requests an immediate read; browser focus
and network return do the same. The owner's in-flight guard coalesces these with
pending reads. Visible account/Connect discovery retains its two-second cadence.
Account identity fencing, selected-host admission, revocation and transport owners
remain unchanged. The watcher disposes its timer and wake listeners on retirement.
See the [implementation record](../../../../../../docs/implementation/adaptive-discovery-polling-20261003.md).

## Computer discovery responsiveness: 2026-10-03

The visible account list requests fresh metadata every two seconds instead of
reading cached status between 30-second refreshes. Desktop and browser readers
coalesce successful reads for one second; their existing failure backoff,
lease expiry and account-generation checks remain. Hidden settings panels pause
this polling. The app-wide watcher retains its five-second default and selected-host
admission rules, with compute-pressure adaptation described above. See the
[validation record](../../../../../../docs/implementation/computer-discovery-20261003.md).

## Native account-switch snapshot fencing: 2026-09-29

The native refresh reader binds its access-token result and revoked-token cleanup to the
session generation that started the read. A late 400/401 for account A cannot clear
account B's in-memory session or its SecureStore refresh token. Cleanup and sign-in
writes share the existing serialized storage lane, including when B signs in while
A's deletion is pending. Native directory reads bind the bearer, account identity and
validated lease response to one generation; a sign-out or switch discards old entries.
The app-wide watcher rechecks the live account before announcing or admitting a host
and reads the selected server IDs for that exact account at decision time. The host
still verifies its bearer and grants; directory metadata grants no access.

Focused tests cover a restored account's directory identity, late refresh rejection,
storage ordering, account-switch/sign-out directory replies and watcher
notice/admission isolation.
The user's installed Samsung app successfully showed ordinary account discovery and
interactive project preview on September 29. That working path is a regression
baseline; these timing races were found in source review, not reproduced on the
Samsung app. The exact installed APK identity was not freshly queried. A reviewed
signed candidate still needs the same ordinary flows plus account-switch timing and
restart checks before release acceptance.

## Onboarding selection (2026-09-29)

The account discovery list exposes the selected live directory offers to the
onboarding step through its public feature entry. The step shows **Select
Computers To Pair With** above the tiles and uses the same host-owned account
enrollment as Settings when **Pair selected computers** is pressed. Successful
browser pairing offers finishing setup or connecting more hosts; a failed pair
stays on the account step for retry. A selected computer already saved by the
account watcher can use those choices without another enrollment. Existing saved
connections remain under Devices.

## Hosted browser billing and deletion: 2026-09-29

The plain-browser Account section now composes the existing Upgrade and account
deletion sections through `runtime.web.ts`. Browser billing obtains a host UUID
from the account-authorized `lyre_billing_account_host` RPC, then sends only an
action, tier and optional referral code to the existing `amble-billing` function.
The browser validates a Checkout or Portal URL against Stripe's exact HTTPS host
before navigating. A signed-in account with no registered computer gets an
explicit connect-computer explanation. The account request and the Stripe
return page never treat navigation as proof of payment; billing status is read
again from the service.

Deletion uses the existing prepare, explicit confirmation and receipt-status
flow. The browser keeps its random status receipt in origin-scoped local storage
beside its account refresh-token storage; the service receives only a hash of
the receipt. A response for a different signed-in account cannot update the
current deletion state. The live service's deletion policy and worker still
control whether a request can be accepted and completed. When self-service is
not configured, the Account card offers the support email request path and
states that no request has been started.

Retention map: the desktop Upgrade controls remain in the shared subscription
section, now reachable in the browser through the web billing bridge; the native
store section remains native. The shared deletion review/request/status UI is
unchanged and now reaches the browser service. Account-selected computer pairing
continues through `lyre.owner.account`; the host issues full owner permissions
only after checking the bound account. App-only account access still fails that
owner admission. Focused browser bridge, owner enrollment and host admission
tests cover these source paths. Deployed service checks are recorded in the
[browser account deployment record](../../../../../../docs/implementation/browser-account-deployment-20260929.md).
Live authenticated checkout, owner pairing and deletion review still require a
registered test account; self-service deletion processing awaits the policy decision.

## Hosted-browser computer discovery: 2026-09-28

The plain-browser account bridge reads `amble-host-directory/list` with the live
Supabase bearer and public project key. It validates the bounded lease response,
keeps only unexpired offers, and strips lease IDs before the shared discovery UI
sees them. Reads are coalesced and retried with a bounded backoff; a sign-out or
account change aborts or discards a pending response. The Edge Function permits
the browser's preflight and response only for `https://app.lyrestudio.net` on the
list route. Browser requests omit cookies. Directory rows remain metadata: the
user selects a computer and host-owned account admission verifies the bearer
again before persisting a connection. The live browser build and Edge Function
must both be deployed and verified for this to work on the public site.

## Saved computers during directory outages: 2026-09-23

The signed-in computer selector keeps last-seen rows for this account when
their server ID and relay public key still match a locally saved connection. A
failed, empty or expired directory snapshot shows these rows as **Saved
connection · Offline**; it does not turn discovery-only peers into saved hosts
or attempt pairing. A renewed directory lease restores the live row. Removing
the saved connection removes its retained row, and sign-out, account change or
a response for another account clears the account-scoped memory. The Devices
list remains the persisted saved-connection owner, including on a cold offline
start; this card only retains directory identities observed in the current
account session. Focused discovery tests cover outage, empty response, renewal,
removal and account isolation.

## Desktop password sign-in: 2026-09-20

Electron now advertises the same optional password capability as native, so the shared
`EmailSignIn` form shows **Use a password instead** on desktop too. `AccountBridge`
carries the optional `signInWithPassword({ email, password })`; the Electron preload
routes it over its own `lyre:account:password` IPC call, Main validates and exchanges
the credential, and the renderer receives only public status. The renderer wrapper
(`runtime.electron.ts`) applies the same mutation fence as every other sign-in, so a
stale password response cannot resurrect a session after sign-out. Rejected codes are
read out of Electron's IPC sentence, so the distinct failure copy still appears on
desktop. Focused desktop account and renderer-runtime tests pass; a packaged sign-in
and live password grant remain separate evidence.

## Selected host auto-pairing and join notice: 2026-09-17

Signing in on one computer no longer pairs every computer the account has published.
The app-wide `AccountHostWatch` (mounted in `app/_layout.tsx`, not in Settings) polls
the account directory while signed in, tells the user once per newly seen computer,
and pairs exactly the computers selected in Settings > Account.

- Selection is a per-account preference in `host-pairing-selection.ts` (AsyncStorage,
  `account-host-pairing-selection`). A discovered computer starts unselected, so
  nothing is admitted without an explicit choice. Unchecking forgets the preference;
  it does not revoke a saved connection — removal stays in Devices > host > Remove.
- Settings > Account shows the computers as a compact selectable grid of platform
  mark and name. There is no per-computer "Review pairing" handoff and no
  unverified-key line; only a changed key keeps its own warning. Selecting a
  not-yet-saved computer reveals a **Pair** action that admits it now through
  `pair-account-host.ts`; the app-wide watcher also pairs selected computers.
- A refused **Pair** shows its bounded diagnostic code and sentence on the card, so a
  silent admission failure names its own cause: `pair-failure.ts` reads the code out
  of the wrapped IPC/validation message and `connection-failure.ts` supplies the copy.
  The background watcher keeps retrying quietly; only the explicit action reports.
- `host-join.ts` is the pure decision: from one directory snapshot, saved hosts, the
  selection and the caller's memory it returns what to announce and what to admit.
  Only `discovered` rows count; saved, unverified and key-changed rows are never
  auto-admitted.
- The notice is an in-app toast plus a real OS notification. Desktop and browser use
  the existing `sendOsNotification`; iOS/Android now schedule a local notification
  through `expo-notifications` (permission requested on demand, Android default
  channel raised to HIGH for a heads-up banner). A local notice is marked
  `paseo.local-notification` so `_layout.tsx`'s foreground handler shows it while
  remote push stays quiet. It is still local, not remote push: delivery to a fully
  closed app needs the separate server push path.
- A computer is announced once per account, not on every app start. The announced
  identity lives in `host-join-announcements.ts` (`account-host-join-announced`),
  and the watcher waits for that store to hydrate before its first poll. Identity is
  the server id plus pinned key, so a changed key is announced again.
- Admission is owned in one place. `AccountSection` only records the selection, so
  the same gate holds with Settings closed. Onboarding passes its own selection for
  its connect step.

Electron has no renderer account bearer, so Main performs the enrollment:
`lyre:remote-owner:enrollAccount` takes only an offer. Main first matches it against
its authenticated directory and protected saved key, then supplies its own live bearer
and installation proof. Account generation, directory expiry and revocation are checked
again before saving the host-issued record. Device restoration composes this existing
path through HostRuntime; older preloads retain a bounded unavailable result without a
renderer-token fallback. Native and plain browser retain their existing bearer path.
See repository-root `docs/implementation/experience-account-restore-20261016.md` for
source fixtures and remaining compile/runtime/device gates.

Account session subscribers receive only `initial-discovery` or `retirement`,
with no identity or credential. Initial startup discovery lets the pending-input
owner restore the same account's durable drafts; explicit sign-out, replacement
and retirement remain synchronous. Existing callbacks may ignore the argument;
notifications without a reason still mean retirement. A failed subscriber cannot
interrupt credential cleanup or other subscribers.

## Reusable mobile password sign-in: 2026-09-14

Configured native account settings now offer **Use a password instead** alongside
the existing email-code method. The masked **Password or access code** field accepts
a password already provisioned by the account backend, including the dedicated
store-review account. There is no embedded reviewer credential, email allowlist,
permanent OTP or special permission bypass. Email verification codes keep their
existing expiry and one-use behavior.

The feature-local `AccountSignInBridge` adds an optional password capability. Native
exchanges bounded credentials only with the configured Supabase password endpoint,
using the same session validation and SecureStore refresh-token persistence as
other native methods. The password is not persisted or returned in account status.
Desktop has its own main-process adapter (see the 2026-09-20 entry).
The input clears after each attempt, method/account change and sign-out. Cancellation
aborts the request; late or superseded results cannot commit a session. Invalid
password input reports `ACCOUNT_PASSWORD_INVALID`. Supabase's machine `error_code`
maps to distinct, bounded failures the UI explains in words: a wrong password or
unknown account is `ACCOUNT_PASSWORD_INCORRECT`, an unconfirmed email is
`ACCOUNT_EMAIL_UNCONFIRMED`, a throttled backend is `ACCOUNT_RATE_LIMITED`, an
account with no password is `ACCOUNT_PASSWORD_NOT_SET`, and a transport failure is
`ACCOUNT_NETWORK_UNAVAILABLE`. Unrecognised rejections and non-Error objects
collapse to `ACCOUNT_REQUEST_FAILED`; backend text is never surfaced.

Focused native/UI tests cover successful exchange, wrong/oversized credentials,
each mapped failure mode, non-Error rejections, overlapping requests, cancellation,
late completion, storage denial, masked input, clearing and the email-code fallback.
Responsive Chromium uses the real web text input. This is source behavior: the
installed APK and existing AAB do not contain it. A rebuilt candidate and physical
native sign-in/restore/sign-out checks remain required. Account sign-in grants no host
pairing, project access or Pro entitlement.

## Recently seen computers: 2026-09-13

The signed-in desktop card can read the explicitly enabled account host directory
through trusted Main IPC. It displays bounded, expiring metadata and compares both
the host ID and pinned key with saved connections. A matching row is not a reachability
or permission claim. Refresh does not enroll, connect or change a saved host.

Account changes, sign-out, deletion and unmount retire pending responses. The reader
uses account generations, request cancellation and bounded expiry/backoff; secrets
remain in Main. Native and browser have separate directory readers with their own
bearers. Earlier package 24 acceptance covered desktop only.
Manual pairing and project permission owners remain unchanged. Current focused
source/browser checks and independent review are recorded in package 24; configured
service and installed acceptance are separate.

## Account deletion source: 2026-09-12

The account Settings composition also mounts the public `AccountDeletionSection`.
It reuses `AccountSection`'s public status to retire an old account's review, error,
completion and held responses without another auth polling owner. The user reviews
the configured effects/retention policy and explicitly confirms the current version.
A received request remains pending until the durable backend job confirms completion.
Existing Stripe checkout attempts can delay processing. Apple/Google subscriptions
remain managed by the store; cancelling them is not a prerequisite to requesting
Amble account deletion. Local projects, provider histories and manual pairings remain.

Desktop uses a narrow main-process bridge. Native uses its existing account authority
and Expo SecureStore for a random deletion receipt, saved before the request. Only a
hash reaches database storage. The receipt permits bounded phase-only status after
sign-out; it exposes no target identity or account records. Completion clears only
the matching local account/receipt, never a newer sign-in. Ambiguous failures retain
the saved receipt for explicit status/retry. Secure storage failure blocks confirmation.

The Supabase receiver and worker require explicit policy version, Stripe disposition,
finite billing/raw-purchase/status retention, permanent purchase-source digest denial,
backup disclosure and worker secret before enablement. No policy values are defaulted.
The digest keeps an old Apple/Google purchase from being assigned to another account
after raw reference pruning; it contains no account binding or purchase proof. These
source changes do not deploy a processor, delete an account, cancel a subscription or
establish the required public web deletion-request path.

Focused client/native/UI tests and responsive Chromium review/error/pending fixtures
pass locally. They use injected transport and credential fixtures; native secure-store,
live billing/Auth, deployed processing and signed-release acceptance remain separate.

`AccountSection` is mounted at `/settings/account` under Access. Desktop
supports Apple, GitHub, Google, email codes and passwords through the trusted
main-process bridge.
The signed-out form is shared with onboarding and places the email inputs first, followed
by the GitHub, Google and Apple actions. Keeping editable fields ahead of the provider
button block prevents those rows from crowding the on-screen keyboard at phone widths.
iOS uses the system Sign in with Apple sheet and supports email codes and passwords.
Google on configured iOS/Android builds uses the native account picker through
`google-sign-in.native.ts` and Nitro Google Sign-In 1.3.0. Android uses Credential
Manager; iOS uses GoogleSignIn. Explicit account selection supports returning and
new accounts. The SDK receives a fresh SHA-256 nonce; Supabase receives its raw
nonce and ID token through the existing `id_token` grant and owns verification.
The SDK's local session is cleared before accepting the Amble session; failed
cleanup refuses the result. Only the Supabase refresh token persists in SecureStore.
Cancellation, sign-out and another sign-in method retire the attempt and abort
an in-flight exchange, preventing late results from replacing the current account.

Build configuration includes only public `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and,
for iOS, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`. Amble's IDs are not committed: official
builds get them from Actions environment secrets (`AMBLE_GOOGLE_WEB_CLIENT_ID`,
`AMBLE_GOOGLE_IOS_CLIENT_ID`), and a local or EAS build sets the variables itself.
Missing IDs, older binaries without
the SDK, F-Droid and unavailable Play Services retain Google PKCE browser login.
User cancellation and rejected native tokens do not start browser login. GitHub
continues to open Supabase in the system browser with PKCE and a per-attempt state
nonce, returning through the registered `lyre://account/callback` deep link. See
[native Google setup](../../../../../../docs/cloud/google-sign-in.md) for
configuration and rebuilt-device acceptance.

Plain-browser web redirects the tab to Supabase with the current origin as
callback and exchanges the returned code on reload. Apple in the browser also uses this
redirect flow. Missing public configuration leaves every method unavailable.

Apple on iOS requires a rebuilt native app with `expo-apple-authentication` 8.0.8,
`ios.usesAppleSignIn`, its config plugin and the matching provisioning entitlement.
The platform button is shown only when Apple authentication is available. Apple receives
a SHA-256 nonce and request state; Supabase exchanges the identity token with the raw
nonce. Only the Supabase refresh token persists in SecureStore. Cancellation, sign-out
and superseding requests prevent a late response from committing an account session.
No Apple private key or OAuth client secret belongs in app configuration.

The signed-in card shows the provider’s bundled logo and allowlisted label, with
the account email beneath the label and the subscription level beside the identity. The
email comes from the current authenticated status and is selectable; missing
email leaves the existing sign-in label visible. This applies in production and
development. Account switches and sign-out use the existing status lifecycle.
See [the identity change and validation record](../../../../../../docs/implementation/account-identity-20261024.md).
The current sign-in method stays with the in-memory
session. A restored session uses Auth's provider metadata only when unambiguous;
linked accounts with an unknown current method show “Signed in.” This display field
never grants access or changes refresh-token storage.

Native sign-in methods use the explicit `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` build variables. Desktop uses the existing public
configuration adapter. Missing configuration leaves sign-in unavailable. Native automatic
refresh failures back off from roughly one minute to fifteen minutes; explicit Refresh
can retry immediately. Sign-out clears only this account's stored session.

Desktop OAuth uses the main-owned temporary loopback receiver and PKCE. Tokens never
cross the renderer bridge. Raw provider errors never appear in UI. Unmount and bridge
changes discard late UI responses. See [Apple setup](../../../../../../../docs/cloud/apple-sign-in.md)
for configured identifiers, secret rotation and live acceptance evidence.

Signing in restores the account session. A recently seen computer can now hand the user
to the normal pairing flow from Settings, but the directory row itself never grants access
or restores permissions. Automatic host/app reconnection remains intentionally gated on a
fresh host-issued pairing approval. Host ownership and paired-device access retain their
existing boundaries; local projects work without a cloud account.

## Account host repair: 2026-11-01

Settings > Host > **Repair connection** re-admits an account-paired computer through the
host instead of only re-probing a saved relay address. `host-repair.ts` reads the
authenticated directory, requires the snapshot to name the live account session, and
accepts only a row with the saved `serverId` and pinned daemon key. `HostRuntimeStore`
then calls the host's account admission, which verifies the live bearer and returns a
fresh credential. The profile is updated in place, so an offline or refusing host keeps
its label, manual routes and drafts.

A changed daemon key is never adopted by repair; it still needs explicit pairing. Manual
(non-account) pairings keep their own authority and are only re-probed, including nearby
discovery and learned relay routes. See the
[release ledger](../../../../../../docs/releases/release-test-ledger.md) for the focused
checks and the remaining installed-device acceptance.

## Sign-in method on the account card

The card draws the method's logo, or a generic account icon, labelled "Signed in with <method>".
The method chosen at sign-in is recorded on the device for that account (desktop: its own
encrypted record; web: local storage; phone: AsyncStorage), because Supabase names only the
original sign-up method, which is ambiguous once several are linked. A session signed in before
this record existed shows the generic icon until the next sign-in, unless one method is linked.
