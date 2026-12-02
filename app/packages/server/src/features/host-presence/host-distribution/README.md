# Store host distribution boundary

`index.ts` is the public entry point. Main requires the MAS runtime plus the
signed edition marker; Node helpers resolve the marker from their enclosing
application. Environment inputs do not select runtime authority. Direct builds
retain their existing defaults.

Executable lookup anchors the nearest `.app/Contents/MacOS/<executable>` suffix,
preserving valid POSIX filename characters. Only `Amble Helper.app` (or `Amble Studio Helper.app` from
builds before the Amble rename) with its exact executable under the owner's `Contents/Frameworks` inherits that
owner's resources. Enclosing app directories and unrelated helpers cannot supply
the marker. The desktop launcher uses the same public bundle parser and refuses
an unparseable Store executable before launching a daemon.

Operation restrictions add denials after existing authentication/validation.
They grant no project, device, account or execution authority. Automatic runtime
owners apply the same edition restriction independently of request dispatch.

`createHostFolderAccess` owns native bookmark scopes for each file-access process.
Main persists selected-folder bookmarks through its desktop scope owner. A stale
folder does not disable unrelated projects. The project filesystem gateway still
enforces per-project access and symlink boundaries between OS-granted roots.

`createRecipientConsentRuntime(home)` binds the Store host's private home and
injects `openRecipientScope` into existing inference owners. A descriptor binds
purpose (`catalog`, `completion` or `screening`), provider, model, exact normalized
URL and disclosure version. The descriptor ID is opaque; public disclosures
include the recipient origin and data class, never credentials or URL queries.
Only the trusted local main IPC can call `RecipientConsentRegistry.decide`.
Registering, listing, pairing, saving a key and subscription eligibility do not
grant sharing permission.

Each accepted decision rotates its generation. A scope retains that generation;
revocation followed by regrant cannot revive it. Callers must retain the scope
for all work derived from its request, await `assertActive` before egress/tool
effects and after asynchronous checkpoints, pass its abort signal to transports,
and call `close` in `finally`. The polling timer aborts an otherwise idle request
on withdrawal; it does not replace boundary checks. A later user turn can open a
fresh scope. Catalogue permission cannot authorize completion for a `*` model.

The existing screening service retains host identity and budget authority.
Its transport rechecks that authority after recipient preparation and reports
actual fetch dispatch before the service decides whether an unknown spend hold
must remain. Missing recipient consent cannot spend or retain a dispatched hold.
The Free transport pins logical account generation before recipient awaits and
checks it again before sending with the current same-identity token.

Focused tests cover denial, persistent decisions, off/on generations, purpose
isolation, invalid state, trusted IPC order and cross-home injection. Native
sandbox execution, actual services and installed Store acceptance remain separate
checks in the task records and release ledger.
