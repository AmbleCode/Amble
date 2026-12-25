# Account access restoration policy

The product calls app-only recipients **users**. Existing `testerGrants` storage,
the internal `tester` role value and the related policy APIs retain their original
names for compatibility. This terminology change does not alter account ownership,
admission, entitlement, restoration or grant validation.

## Bound directory responder: 2026-09-12

Binding deadlines must stay anchored to the clocks sampled before ownership is
persisted. Adding the remaining lifetime to a timestamp after a slow save extends
the original challenge/proof deadline. Desktop correctly rejects that response
and clears the binding, preventing directory publication even when relay is on.
The regression suite covers delayed saves and expiry during persistence. The
2026-09-20 source repair requires an updated host build; source tests do not
establish installed-device recovery.

The public entry exposes `createHostDirectoryResponder`, mounted by bootstrap beside
the account binding. Local-owner IPC can request `/directory/context` and submit a
bounded `/directory/respond` packet; TCP is denied before JSON parsing. The injected
decrypt capability retains the actual daemon key in bootstrap and clears derived keys.
The responder binds the encrypted challenge to the consumed receipt, current account
session, exact daemon identity/offer and original expiry. It checks the binding again
after awaiting decryption, retires replayed challenges and erases plaintext on terminal
or late completion. Replacement, expiry, disconnect and shutdown cancel pending work.

`hostDirectoryOffer` adds the computer's display name and platform to the directory entry only.
Both are optional, display-only and outside the offer digest.

Strict protocol fixtures, real local IPC/TCP denial, actual backend NaCl/relay crypto
and lifecycle tests pass with independent source review. This establishes source and
local integration behavior, not deployed JWT/Deno/scheduler or remote client admission.

`resolveAccountAccess` implements the owner's clarified role rule as a pure decision:
an account bound by trusted sign-in on the local host receives owner/development
authority for that host. A user receives only apps whose host ID, stable app ID,
account ID and still-active original grant all match. Removing an app, changing its
ID, revoking its grant, or changing the account removes it from the result.

This decision is not mounted in device admission and creates no grants. Do not pass
client-supplied ownership or role fields to it. Admission still requires verified
account/session identity, host-owned ownership/user provenance and a live original
preview grant. Recheck the decision at admission and app access, and close restored
sessions on revocation. Directory discovery is not authority.

`AccountAccessStore` persists the selected host's stable app IDs, owner account binding
and user associations. Removing and recreating a workspace/script target produces a
new app ID and removes its old associations. Existing store tests cover those rules.
The store is not composed into enrollment, directory discovery or admission. Stored
associations do not replace current grant validation or revocation checks.

`createAccountHostBinding` and `createAccountHostBindingRoutes` implement the separate
local-host ownership proof lifecycle. Bootstrap gates `/api/account-access` on the
existing local IPC listener before JSON parsing; the feature router repeats that
local-owner gate. Loopback TCP and selected remote hosts cannot bind an account.
`POST /challenge` accepts an empty object and returns the actual daemon ID/key with
a fresh nonce. `POST /bind` accepts that context and an opaque proof receipt; the
injected fixed-service verifier consumes the receipt and verifies a live account
session before `bindOwner` persists the returned account ID. The daemon receives no
Supabase access or refresh token. `POST /clear` accepts one exact nonce, so an old
account's delayed clear cannot cancel a different pending binding. `GET /` exposes
only bounded status, host ID and optional expiry.

Each pending nonce and verified binding lasts at most 90 seconds. Wall and monotonic
deadlines prevent a wall-clock rollback from extending authority. Pending renewal
preserves the current binding until its deadline or verified replacement. Clear,
request disconnect, replacement and shutdown abort pending verification; late results
cannot persist ownership. Restart clears the persisted binding until fresh verification.
An unavailable optional store/service does not grant ownership or replace manual pairings.

The Desktop account owner supplies private credentials only to the fixed proof issuer.
Its feature-local host-binding sync tracks active and pending nonces by account generation,
aborts on sign-out/switch/deletion, and clears both known nonces independently. Status
polls do not issue proofs; the background owner schedules renewal without blocking
independent billing work. Trusted launch configuration supplies the host's public
`AMBLE_ACCOUNT_ACCESS_URL` and `AMBLE_ACCOUNT_ACCESS_PUBLISHABLE_KEY`; no renderer-selected
endpoint or private service key is accepted. Backend enablement and an operator-owned
prune schedule remain separate deployment requirements.

Focused tests cover real local IPC versus TCP denial, proof/replay/expiry checks,
conditional clears across accounts, renewal, monotonic expiry, cancellation and late
native HTTP responses. The backend's isolated PostgreSQL fixtures exercise actual
SQL roles, live-session/deletion denials and the HTTP-to-SQL exchange. These checks do
not establish deployed JWT validation, a running prune schedule, directory discovery,
remote restoration, account-derived device grants or physical cross-device acceptance.

## Explicit sign-out

`POST /sign-out` takes an empty object over local owner IPC. It cancels any binding being
verified, retires the current one and removes every account device, whether or not anything is
bound, so a sign-out right after a host restart still removes them. `POST /clear` only ends a
binding this run knows; an unknown challenge does nothing, because during an account switch it
may belong to the previous run while the new account is already bound. Desktop sends `/sign-out`
for a real sign-out or account deletion only, queued ahead of any later account's requests. A
host without the route refuses it and Desktop shows the unconfirmed removal warning.

## Clearing the owner

`bindOwner(null)` clears the owner in memory before it writes, so a sign-out whose write fails
(including the startup clear on a full disk) leaves no account able to enroll as Owner. A new
owner is written first and keeps the previous value if that fails. Every failed save is reported
with `ACCOUNT_STORAGE_UNAVAILABLE`.

## Unfinished device removal

A bind or clear whose device removal fails answers `ACCOUNT_DEVICE_REMOVAL_INCOMPLETE` and keeps
no owner binding. `GET /device-removal`, local owner IPC only like the rest of this router,
returns `none`, `pending` or `unsaved` for the Desktop warning. The marker and the refusal belong
to the pairing store.
