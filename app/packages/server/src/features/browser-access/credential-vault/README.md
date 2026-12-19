# Credential vault

Host-side, encrypted credential vault for Amble bots. It stores API keys, TOTP secrets and
payment cards for host-owned browser fills and a future owner-approved secret request path.
This folder is self-contained and is **not yet wired to RPCs, the UI, tool registration or
bootstrap**. Nothing in Amble calls it yet.

## Files

- contracts.ts - Zod schemas and types. Item kinds are api-key, totp and card. Metadata is
  id, label, kind, botIds, askFirst, createdAt and updatedAt. All inputs are bounded; TOTP
  secrets must decode as base32; unknown fields are rejected.
- totp.ts - RFC 6238 TOTP and RFC 4648 base32 decoding with no external dependencies.
  HMAC comes from node:crypto (SHA-1 by default, SHA-256 and SHA-512 optional). Validation
  covers digits (6 or 8), period, algorithm and time.
- store.ts - Host-private encrypted per-item storage under
  <ambleHome>/credential-vault/, modeled on the site-logins store. Each item is one
  owner-only file named by the SHA-256 hash of its id. Files are AES-256-GCM encrypted with a
  key from a separate owner-only vault.key file; the id hash is bound as AAD so a record
  cannot be moved to another item. Reads are bounded and refuse symlinks. Writes use
  writePrivateFileAtomicSync with owner-only ACLs. listSummaries() skips unreadable or
  tampered files.
- scope.ts - Pure scope resolution. credentialScopeFor(item, botId) returns allow, ask or
  deny; credentialFieldsFor(record, scope) returns the kind-specific fill fields or null
  for a denied scope.
- index.ts - Public exports and createCredentialVault({ ambleHome, now? }), which wraps the
  store with save(draft), list(), remove(id), reveal(id), scopeFor(id, botId) and
  totpCode(id, timeMs?).
- vault.test.ts - RFC 6238 vectors (6 and 8 digits), base32 validation, vault CRUD roundtrip,
  encrypted-at-rest checks, summary redaction, per-bot scope and malformed-file handling.

## Security notes

- Owner-only key. Secrets and the AES key live apart: every record is encrypted with a random
  32-byte key from vault.key, written with owner-only permissions on POSIX and a restricted
  ACL on Windows. Losing the key makes records unreadable; copying only the item files
  reveals nothing.
- Bound records. Inputs are size-bounded, reads cap file size, symlinks are refused, and the
  id hash is authenticated as AAD. Corrupt, truncated or swapped files are skipped and never
  throw from read/list paths.
- Summaries never carry secrets. list() and store.listSummaries() return only public
  metadata; secret fields (secret, secretBase32, cardholder, card number, expiry, CVV, TOTP
  options) are omitted. reveal(id) is owner-only and returns the raw record.
- Per-bot scope. If botIds is "all", every bot is scoped; if it is an array, only listed
  bots are scoped; otherwise the result is deny. When askFirst is true, an in-scope bot gets
  ask instead of allow and must obtain owner approval before any secret field is read. An
  unknown item or empty bot id always denies.
- TOTP stays host-side. totpCode generates a short-lived code on the host; the model sees at
  most the code for an authorized use, never the stored base32 seed.
- No vendor code. Inspired by Rakazo's bot secrets concept (github.com/elie222/rakazo,
  Apache-2.0). The implementation is original Amble code; no Rakazo source files were copied.
  Each source file carries the adaptation comment.

## Integration hooks (not wired yet)

- Browser fill. A host broker can resolve scopeFor(id, botId). For allow, call reveal(id) and
  pass the kind-specific fields to a browser fill command; for ask, prompt the owner first.
  Secrets must stay in host/broker arguments and never be returned in tool results, events or
  logs.
- request_secret tool. A future agent tool can request an item by id or label. The host
  resolves scope, asks the owner when ask, fills the page or returns a status, and for TOTP
  calls totpCode only after authorization. The model should receive status and non-secret
  metadata only.
- Management surface. Owner-only RPCs and a Settings screen can list summaries, save or
  rotate drafts, remove items and edit botIds / askFirst without revealing secrets.

## Not mounted yet

- No RPC or owner route is registered.
- No app UI, Settings screen or schema/export wiring exists.
- No agent tool (request_secret or similar) is registered in paseo-tools.ts or bootstrap.
- No browser fill or permission prompt integration is connected.
- No default directory creation happens until the first save, and no migration/import path is
  defined.
