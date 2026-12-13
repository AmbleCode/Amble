# Encrypted push

Seals a computer's pushes so Expo, Apple and Google carry only ciphertext. Off until the person
turns it on, and only in builds prebuilt with `LYRE_PUSH_ENCRYPTION=1`.

- **Keys.** The phone makes one random 32-byte key per computer, stores it in the Keychain
  (iOS, shared App Group) or Keystore-backed storage (Android), and sends it to that computer in
  `register_push_token` over the existing connection. A direct unencrypted LAN connection
  protects the key exactly as far as it protects the chats themselves.
- **Wire.** AES-256-GCM; see `@getpaseo/protocol/push-encryption`. The host sends fixed generic
  words plus the envelope. Libraries: `node:crypto`, CryptoKit, `javax.crypto`, `@noble/ciphers`.
- **Preview levels** are applied on the phone: Generic (default), Chat names, Full previews.
- **Actions.** Approve only at Full previews and only when the request was not cut short; the
  other levels offer Deny. The app opens the envelope again on tap before acting.
- **Failing closed.** A push that does not verify, is older than a day, or repeats keeps the
  generic words. A computer too old to seal is not registered while encryption is on.
- **Not covered.** Expo, Apple and Google still see that a push was sent, when, its size, and the
  app icon number. Keys are replaced when encryption is turned off and on again, not on a timer.
