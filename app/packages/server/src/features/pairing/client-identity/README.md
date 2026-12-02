# Canonical saved pairings

The public `index.ts` supplies the shared `PairingSnapshot` and channel-bound identity
proofs to remote owner/developer access and app-viewer access. Bootstrap creates one
snapshot and closes it during failed startup or daemon shutdown. Grant owners retain
permission, invitation, credential and revocation checks; identity only deduplicates the
20 saved-pairing count. It does not activate the separate 10/25 live-client pool.

`client-pairings.v1.sqlite` is the only grant authority. Its `.activated` SQLite witness
contains migration state, never grants. Both use verified DELETE journal mode and EXTRA
synchronization. Mutations acquire BEGIN IMMEDIATE and reread current authority before
counting and committing. The host must provide unflagged `node:sqlite` (Node 22.13 or
later); unsupported runtimes fail before migration with PAIRING_RUNTIME_UPDATE_REQUIRED.

Migration preserves exact legacy JSON bytes inside the authority database and leaves
the original files untouched. The witness commits first. Missing, corrupt or incomplete
database/witness pairs stop admission with PAIRING_STORAGE_REPAIR_REQUIRED instead of
reimporting stale authority. Lock contention denies that call only. So does a full disk
(SQLITE_FULL) or a failed read or write (SQLITE_IOERR) on a read, or on a write declared to keep
all access (`keepsAccess`: enrollment, linking, last-seen, turning Wake-on-LAN on). Every other
write fails closed: a revocation or removal that cannot be saved blocks the store, and so does a
failed account sign-out sweep, whatever the cause. Damaged storage (SQLITE_IOERR_DATA,
SQLITE_IOERR_CORRUPTFS, a failed schema check) always blocks. A blocked store denies every call
until the host restarts, which also blocks account host binding and so drops the computer from
account discovery. A restart reads the committed grants, so a manual removal that failed must be
made again. An account removal is remembered; see "Unfinished account removals". Interrupted migration requires offline, backup-assisted local
repair; there is no automatic rollback or repair utility. Back up both SQLite files while
the host is stopped. Do not run an older binary against retained legacy files: it may
restore stale access. Staged upgrade, restore and old-binary rollback acceptance remain
release gates.

Persisted permission names are deliberately forward-compatible: a rollback build retains
bounded names introduced by a newer daemon, but filters unknown names out of authentication
and management responses. This lets the older daemon start without granting a capability it
does not understand or erasing authority needed after re-upgrade. Protocol enrollment and
approval remain strict to the permissions supported by the running build.

Unlinked legacy grants count separately. The explicit **Update saved pairings** action
uses each current private credential and a fresh proof on its authenticated channel to
link them to this installation. Existing permissions stay independent. Revoked grants
cannot link; replacing an already linked identity needs fresh host approval. If the
installation key is lost, obtain a new invitation rather than silently rekeying grants.

Enrollment commits before consuming the invitation or returning its credential. A denied
21st identity leaves the invitation usable; another approved grant for an existing
identity does not increase the count. A crash after commit but before the response can
leave an inaccessible counted grant. The host must explicitly revoke that grant before
retrying; no automatic permission expansion or orphan cleanup occurs.

The platform signing keys stay in native SecureStore, Electron safeStorage, or the trusted
browser origin's IndexedDB. Browser gateway tickets remain bound to that origin and one
channel; the gateway exposes no general signing API. Tests exercise real signatures and
SQLite recovery boundaries. They do not certify power-loss behavior, packaged runtime
support, installed-data migration or physical-device acceptance. See repository ADR-0013
and ADR-0014 for the identity and persistence decisions.

## Unfinished account removals

An account sign-out, deletion or switch removes the owner devices admitted through the old
account. Before the first removal the sweep creates an empty marker in the host home,
`account-sweep-pending` (remove every account device) or `account-sweep-pending.<account id>`
(keep that account's). It carries no data, so it can be created when the disk is too full to
write the database.

While a marker exists, `PairingSnapshot.read()` reports the swept devices as revoked, from the
first read of a new process, so admission, LAN proofs and Wake-on-LAN refuse them. `RemoteAccess`
replays the removal as it starts; a replay that fails on a full disk or a locked database leaves
hand-paired devices working and tries again at the next account binding or restart. The marker is
deleted only after the removal commits. A later sweep never narrows an unfinished one, so signing
the old account in again does not restore its devices.

If the marker itself cannot be created the removal is `unsaved`: the devices are refused by this
process, each status read tries again, and a restart before that succeeds forgets it. Do not run
an older binary over a pending marker; it ignores it and admits the devices.
