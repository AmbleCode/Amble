# Bot package preview

Owner-only `song.bot-import` (ADR-0319). Preview only; it creates nothing.

- Input is JSON text bounded at 400 KB of UTF-8, parsed with a strict `amble.bot-package/1` schema.
  Unknown keys are rejected rather than guessed at.
- The draft is paused: every schedule is `enabled: false`, every skill is `pending_review`, and
  connections are listed without being granted.
- Credential-looking filenames are excluded by name, best effort (`.env`, `id_rsa`, `*.pem`,
  `*.key`, `credentials`, `secrets`, `passwords`, `tokens`, `api-keys`, `private-keys`, `auth`).
  This is a filename filter, not a content scan.
- Creating the Bot, enabling a schedule, installing a skill and granting a connection stay with
  their existing owners and approvals. There is no create/apply action here.

Owner authority is checked before the JSON is read or parsed.
