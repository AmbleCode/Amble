# Credential pool (app)

The Settings > AI & agents > Connections section **Accounts and keys**. It drives the host's
credential pool ([ADR-0208](../../../../../../docs/adr/0208-hermes-credential-pool.md); host side
in `packages/server/src/features/providers/credential-pool/README.md`) through `client.providerPool`.

- Gate: `server_info.features.credentialPool`. Without it, or without `daemon.manage`, the section
  keeps its title and shows one line: loading until the computer has described itself, offline,
  owner access needed, or an update notice.
- `credential-pool-section.tsx` is the one call site (rendered by `DirectProviderConnections`).
  The host body is keyed by host and its controller is closed on unmount, so a late response from a
  previous host cannot update another one.
- `pool-controller.ts` holds the snapshot. Every response carries the full snapshot, so mutations
  adopt it instead of calling `list` again. One tracked request at a time; polling uses
  `track: false`.
- `model.ts` (grouping, source notes, status, move math) and `login-flow.ts` (Codex poll timing,
  poller) are pure and unit tested.
- Sign-in: Claude is open URL, paste code, `login-finish`. Codex shows the user code and polls
  `login-finish` every `intervalSeconds` (3 s minimum). The poller lives in the Codex step's
  effect, so closing the sheet, going back or unmounting stops it. A diagnostic ends the flow with
  a retry.
- One list (ADR-0341): the Connections screen passes `screen`, its own saved-connection flows.
  Rows then offer on/off, **Edit** or **Rename** and CLI **Sign in**, and **Add account** hands API
  keys and CLI sign-ins to those flows. A host that does not send `describesConnections` shows the
  update notice instead. Claude and
  Codex have one row each. Where the computer supports their native accounts, that row asks how to
  sign in: the agent's own CLI on that computer, or the browser code (owner request 2026-12-12;
  `sign-in-method.ts`). Otherwise it goes straight to the code. A saved CLI account for either
  keeps its row actions, including **Sign in** when it expires.
- One list per provider (owner decision 2026-12-30). Where the host sends `replacesAccounts` and has
  `providerInstances`, adding a Claude or Codex sign-in makes a provider copy and signs it in
  (`connections/direct-provider-connections/copy-sign-in.ts`). Saved logins stay where they are.
  **Sign in again** on one signs a new copy in first, then `replace` gives it the old place; a login
  a conversation still uses stays right below. Closing an unfinished sign-in asks before deleting the
  new copy, and removing any copy says its sign-in folder is deleted. Copilot, OpenCode and Oh My Pi
  sign-ins are not copies yet. Copies shown here are left out of the Provider copies section.
- Provider terms (read 2026-12-13): Anthropic does not permit third-party developers to offer
  Claude.ai login or hold its tokens, and does permit a person signing in to the unmodified Claude
  Code binary (code.claude.com/docs/en/legal-and-compliance). The CLI way is that binary. Do not add
  another Amble-run Claude sign-in.
- Add account lists one row per way in: the provider's mark from `components/provider-icons.ts`
  (a key for an API key), the name and what choosing it does. API key comes first, then the
  Claude, Codex and CLI sign-ins (owner decision 2026-11-29). No row is emphasized.
- Drafts live in the sheet's own state; snapshot updates never reset them. Nothing polls while the
  panel is hidden.
- UI copy says Amble. The page has no Hermes import (removed 2026-11-27: the
  accounts it would bring in are already in the list). The host's `import-hermes` operation stays
  for clients one release back.
- A Mac host sends `keychainCopy`. Turning on existing logins then shows a second warning, that
  the Keychain access token is copied into a private file in Amble's account folder; only accepting
  it sends `allowKeychainCopy` (owner decision 2026-11-29, ADR-0392). Declining still turns the
  other logins on. With them already on, a row under the switch offers **Review and allow**.
- Strings: `src/i18n/resources/credential-pool.ts`, in all ten locales; `src/i18n/credential-pool-resources.test.ts`
  checks keys and `{{fields}}` match English.
