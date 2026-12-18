# Host restoration across devices

A second device that signs into the same account reaches the same hosts and their
projects with no QR code and no manual pairing. This feature owns the decision about
what to restore and composes three owners that already exist:

- the account host directory, read through `AccountBridge.directory` (desktop Main IPC,
  or the native account service in `features/account-billing/account/runtime.native.ts`);
- the hosts already saved on this device, from `HostRuntimeStore.getHosts()`;
- the owner admission lifecycle, `HostRuntimeStore.enrollAccountHost`, which is the same
  path a manual owner pairing uses.

## Security statement

Restoration grants no new authority.

- It surfaces only hosts the account already owns. The only hosts it admits are rows the
  signed-in account's own directory returned, matched to the account id being restored.
- It reuses existing permissions. Admission returns whatever principal and permission set
  the host already resolves for that account; this feature never requests a role and never
  adds a permission.
- It never carries a credential. The bounded offer it passes holds only routing metadata
  (`serverId`, `daemonPublicKeyB64`, `relayEndpoint`, `relayUseTls`). Lease ids, invitation
  codes, account tokens and account identity stay in their existing owners.
- It never trusts a caller-supplied offer. `runDeviceRestore` only enrolls offers its own
  directory decision selected, so no caller can widen restoration past the account.
- A saved host whose pinned key changed, or that has no key to verify against, is withheld
  for explicit review instead of being silently replaced. A directory answered for another
  account is withheld entirely.

This is a composition layer, not a second directory and not a new admission authority.
Manual pairings, local projects and signed-out workflows are untouched.

## Decision

`decideRestore` is pure. Given one directory read, the saved hosts and the account being
restored, it returns a `RestoreDecision`:

- `restore`: hosts the account owns that this device has not saved.
- `withhold`: rows it refuses, each with a reason — `expired`, `key-changed`,
  `unverified-identity`, or `different-account`.
- `alreadyLinked`: saved hosts with a matching pinned key.
- `phase` / `code`: `unavailable` means the directory could not be read at all; otherwise
  the directory phase and its existing diagnostic code pass through.

## Running a restoration

`restoreAccountHosts({ accountUserId })` wires the real seams. `runDeviceRestore(deps)` is
the same flow with every seam injected, so the tests exercise it without an account, a
relay or a daemon. A run reports `restored` host ids, bounded `failures` (diagnostic code
per host) and a bounded `code`. `describeDeviceRestore(run)` produces user-facing copy that
repeats only codes, host ids and reasons.

Native app-only account grants use `runAccountPreviewRestore` through the client-preview
bridge. A successful host response, including an empty grant list, replaces only that
host's `account:` records. A failed or offline host keeps its saved cards; manual
pairings are never removed. The app-wide preview watch restores once after account
change and once per authenticated host connection epoch. The native viewer's reconnect
event also retries its account-derived host. Concurrent syncs are serialized by the
bridge, and a changed account generation cannot persist an earlier run's grants.

## Platform reality

| Platform             | Directory                  | Account bearer in the client | Result                                                               |
| -------------------- | -------------------------- | ---------------------------- | -------------------------------------------------------------------- |
| Native (iOS/Android) | native account service     | yes                          | restoration runs                                                     |
| Electron desktop     | Main IPC                   | never exposed                | existing Main-owned enrollment, with directory/account/key fencing   |
| Plain browser        | configured account service | platform account owner       | configured account admission; otherwise `ACCOUNT_ACCESS_UNAVAILABLE` |

Electron composes the existing `remoteOwner.enrollAccount` capability through HostRuntime;
it does not request a renderer bearer. Main refreshes its own authenticated directory,
selects the matching bounded offer and verifies its account generation and protected key
before contacting the host. It rechecks that lifetime before saving the host-issued grant.
An older preload without account enrollment still reports `ACCOUNT_ACCESS_SETUP_REQUIRED`;
manual pairing remains available. This is source/fixture evidence, not installed acceptance.
See repository-root `docs/implementation/experience-account-restore-20261016.md`.

## Not in scope

Automatic restoration does not wake a powered-off host, and it does not create a host that
the account never bound. Server-side discovery, host-bound account proof and deployed
cross-device verification remain separate evidence owned by
`plans/account-reconnection/`.

## A computer saved without a pairing

A computer can already be saved without this device holding a pairing for it, for
example one reached only over SSH or a direct connection. Automatic restoration
leaves it alone. App preview and the account computer picker can pair it on an explicit
press (`saved-computer-pairing.ts`) through the same account admission, which the host
decides. The saved connections stay, an existing pairing is never replaced, and a pinned
relay key must match (`saved-computer-key.ts`).
