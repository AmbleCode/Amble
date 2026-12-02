> **Retired 2026-10-28 (protocol beta.176).** Claude and Codex subscription logins are no
> longer repackaged, sent to another computer or stored there. The host answers `prepare`,
> `export`, `import` and `reconcile` with `SUBSCRIPTION_TRANSFER_RETIRED` before any key
> approval, credential read or file write. `inspect`, `receipt` and `cancel` remain.
> Users sign in natively on each computer (Settings > AI & agents > Connections). Accounts
> already copied keep working and carry `copiedLogin` so the client offers explicit removal.
> The service, crypto, native store, private storage and token readers were deleted; every
> operation now returns the retirement diagnostic after the Owner check (`cancel` is a no-op).
> The text below is historical.

# Owner account transfer

Public entry: `index.ts`. Bootstrap composes `OwnerAccountTransferHost` and fixed
native account configuration; physical Session controllers own live Owner/transport
checks and disposal. Protocol beta.97 and client correlated RPC supply bounded
requests. The renderer owner is `app/features/owner-account-transfer/index.ts`,
reached through Settings > AI & agents > Connections > Codex/Claude accounts >
Use account from another computer.

An Owner explicitly reviews source account and destination, obtaining both signing
identities over authenticated Owner connections. Pairing-family labels, discovery,
Developer grants and trusted plugin sockets do not authorize credential access.
Fresh signed X25519 offers bind provider/account/computers/expiry/local-only;
HKDF-SHA256/AES-256-GCM seals only the native login. Default local-only checks the
actual two physical sockets; explicitly permitted relay sees only ciphertext.
Cancellation, expiry, key replacement, revocation and replay fail closed.

`native-store.ts` owns fixed roots, separate inactive profiles and metadata journals.
Provider codecs (removed with the transfer code) normalized only
renewable native subscription fields. No arbitrary path, shell, Keychain namespace,
browser cookie, config/history or unrelated secret is transferred. Codex keyring-only
storage is unsupported; native ChatGPT file storage is supported. Claude reads scoped
macOS Keychain first and private file on absence; locked or denied storage never
falls back. Metadata inspection reads no Keychain passwords, is asynchronous and
canceled within a shared three-second budget, with at most four reads in flight.

Saved credentials are private native plaintext files, not encrypted-at-rest claims.
POSIX modes/owner and Windows exact DACL/owner are enforced. File identity stays
bound to the descriptor through ACL checks; paths, symlinks and sizes are checked.
New Claude homes bind both native and Anthropic storage, with custom OAuth and
external profiles suppressed. Default/legacy sources with active external profile
metadata are unavailable rather than guessed. Private metadata is never sent to clients.

Journals precede staging and publish; explicit reconciliation completes interrupted
writes without another import. Unknown acknowledgments persist only destination/
transfer identifiers on the client. A copy is not available to agents until native
subscription method/home and a fresh selectable catalog are verified and durable
proof is committed. Registry enablement also checks proof after restart.

Synthetic tests and browser evidence qualify implementation boundaries, not live
provider accounts. Copied refresh tokens may rotate; native providers own renewal,
and signing in again/reseeding may be required. Native Codex inference-only remote
execution remains unqualified; transfer enables its existing local native account
instead. See the repository implementation record and ADR-0055 for evidence/limits.
