# Site logins

`index.ts` is the public entry point. An agent calls `request_login` for the site open in a
Amble browser tab. The person answers in a private card; the host fills the page's own fields.

- **The model never sees credentials.** The tool returns only a status. Events to clients
  (`SiteLoginEvent`) carry no secret. The secret is only an argument to broker `fill` commands.
- **Password manager logins ask first.** See [password-managers](../password-managers/README.md).
- **Origin lock.** `fill.ts` re-reads the tab URL from a fresh snapshot before every fill and
  refuses unless its canonical origin equals the requested one (`origin.ts`: https, or http on
  loopback only; no embedded credentials).
- **Request ownership.** Submit, cancel, "sign in on the page" and the remember answer are
  ignored unless they come from the agent the request was raised for. `dispose(agentId)`
  cancels everything in flight.
- **Remember for future runs.** After a successful first sign-in the card asks. The credential
  is held in memory for two minutes, written only on a yes (`store.ts`: AES-256-GCM, separate
  owner-only key file, one file per origin, record bound to its filename hash), and dropped on
  no or timeout. Saved logins are used automatically for the same origin; a saved login that
  fails falls back to asking. `forget(origin)` removes one; `list()` never returns passwords.
- **Saved authenticator keys.** The remember card also accepts an optional authenticator setup
  key (base32 or `otpauth://totp/...`). It is stored encrypted with the login as a canonical
  `otpauth` URI and never returned by `list()`, which only reports `hasTotp`. `request_code`
  generates the current code from it and fills the page's code field without showing a card;
  `ignoreSaved` skips it when a code was rejected. Invalid keys are rejected and save nothing.
- No prompt surface attached (`hasPromptSurface`) reports `browser_unavailable` instead of waiting.
- **Late answers stay private.** Issued request ids (and their `:remember` follow-up) stay
  recognizable for 15 minutes after settling. A duplicate or late `agent_permission_response`
  is consumed here and answered with the sanitized decision; it is never forwarded to the
  provider session, approval suggestions, timeline or the raw response echo. A failure inside
  the store or fill path is swallowed rather than rethrown, because a thrown message could
  otherwise reach the session logger and activity log.

Wiring uses the existing `permission_requested` / `permission_resolved` messages for the prompt.
`request_login` is registered in `paseo-tools.ts` and bootstrap, and the private card lives in
`app/packages/app/src/features/navigation/pending-input/`. Saved logins are listed and forgotten through the
owner-only `site_logins.*` RPCs (Settings > Integrations > Saved sign-ins), which return origin,
username and saved time only.

Password fields are confirmed with the page itself: snapshots omit the input type, so `fill.ts`
asks the tab whether the element is `type="password"` (label match alone is not trusted, and an
unlabeled password field is still found). Dropdowns and search boxes are never filled.

Protocol decision and compatibility: [ADR-0106](../../../../../../docs/adr/0106-private-site-signin-prompts.md).
