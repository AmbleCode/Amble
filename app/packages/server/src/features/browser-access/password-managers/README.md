# Password managers

Lets `request_login` (see [site-logins](../site-logins/README.md)) sign an agent in from the
person's own 1Password (`op`) or Bitwarden (`bw`) command-line tool, on the host that runs the
browser. The agent still gets only a status.

- **Order.** `SiteLogins.request` tries the login saved in Amble, then an unlocked password
  manager, then asks the person in the private card. `ignoreSaved` skips both.
- **Approve each use.** Unlocking does not hand logins to agents. For every use the person is
  asked, with the manager, the saved item's name and the site; only the host owner's own app can
  say yes. No fills nothing and shows the sign-in card. Locking while the question is open
  withdraws the login. With no client able to show the question, the manager is not used.
- **Unlock.** The person unlocks in Settings > Integrations > Password managers
  (`password_managers.manage.request`, owner-only, ADR-0127). The master password is sent once.
  `bw` receives it through the child's environment (`--passwordenv`), `op signin` on stdin. Only
  the returned session token is kept, in memory, for 30 minutes; it reaches only the one `op` or
  `bw` command that needs it (`BW_SESSION` / `OP_SESSION`), never a command line.
- **Environment.** `op` and `bw` get only the variables they need to start, reach their server
  and read their own settings, not the host service's whole environment.
- **Bitwarden state.** `bw sync` runs after unlock and again before reporting that there is no
  login. A signed-out tool is reported as such. **Lock** also runs `bw lock`, so the token stops
  working; this locks the same `bw` session everywhere it was shared.
- **Origin lock.** A manager item fills only on an origin saved on that item (exact match; a
  look-alike such as `acme.test.evil.com` does not match). The existing `fill.ts` re-reads the tab
  URL before every fill.
- **No echo.** `PasswordManagers.fillFor` hands the credentials to a callback and returns only
  `{ manager, filled }`. Responses list detection, enabled and unlocked flags only.
- **Detection.** `--version` decides. Only a missing binary (`ENOENT`) is "not detected"; a check
  that times out (12s) or fails reports `detected` with `notAnswering`, and unlock still runs. A
  successful check is remembered for 10 minutes. A lookup for a locked manager runs nothing.
- **Opt-out.** A detected manager is on by default. Turning one off locks it and is saved in
  `password-managers.json` under the Amble home.

## Upstream

Approving each use follows `server/approvals.ts` in
[paseo-secrets-manager](https://github.com/Assistedly-Inc/paseo-secrets-manager) at
`0cec8b66e92848435b9bab5b405f1a6768a43da7` (Apache-2.0, Copyright 2026 Zhou Yurui):
an unlocked vault is not standing permission. Reimplemented over Amble's own permission prompts;
no code was copied.

Behavior includes MIT-licensed credential vault work.
and `tools/browser_vault_tool.py` at `3a0b60989fc7a2dfcef6575a3c20c3d8a28edcd4`.
MIT, Copyright (c) 2025 Nous Research. Full license:
[hermes-agent-3a0b609-MIT.txt](../../../../../../legal/licenses/hermes-agent-3a0b609-MIT.txt).
Reimplemented in TypeScript with injected process execution; no upstream code was copied or run.

Ported from later upstream commits (same repository, MIT), re-expressed for the broker-based fill
in `../site-logins/fill.ts` and `identifier.ts`: a page-forged verdict never counts as a password
field (`0a577a92c`), the origin is re-read right before each write (`0b6a1170a`), the identifier is
read back until stable and `identifierFilled` is reported (`937eac1cc`), and phone numbers typed
with separators or `(+48)` are recognised and compared by digits (`619e0c81d`, `3379a8b8b`).
Not applicable: the per-fill stamp attribute (`3f5068c4a`, `9ee2507d9`), because the broker
addresses fields by snapshot ref and stamps nothing on the page.

Not ported yet: 1Password service-account tokens, cards and addresses, and the read-only
"your browser's saved logins" source. TOTP authenticator keys are saved with a remembered site login
in `../site-logins/` and fill the code field automatically; password-manager TOTP items are not read.

Reviewed on 2026-11-23: `base.py`,
`bitwarden.py` and `onepassword.py` are unchanged. `unlock.py` only lets a caller name the prompt callback
in `can_prompt_here`, which Amble has no counterpart for (unlock is an owner-only Settings action).
`browser_vault_tool.py` adds fill hardening that belongs to the original CDP fill path: the operation is pinned to
the page session whose origin was checked, its stamps are removed on every exit, a fill is read back until stable
and retried per key on a masked field, and a login reports `identifier_filled`. Amble fills through the browser
broker in `site-logins/fill.ts`, so none of it was ported. A read-back check that returns no secret is the one
idea worth a later change there.
