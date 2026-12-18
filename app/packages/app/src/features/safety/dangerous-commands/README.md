# Dangerous command check setting

`DangerousCommandPolicySettingsSection` renders the owner's switch in the selected computer's
Settings > Permissions card, above Web access and the locked-host rows. It is gated on
`server_info.features.dangerousCommandPolicy` and on `daemon.manage`: a Viewer or an older host
sees no row, and the host refuses the RPC anyway. No agent tool can reach this path.

The row reads and writes the same `dangerous-commands.json` `mode` the agent manager reads per
permission request (ADR-0230). Turning it off asks for confirmation; turning it on does not. The
host preserves `allowRules` and unknown keys, writes atomically, and refuses to overwrite a file
it could not read. `AMBLE_DANGEROUS_COMMAND_FLOOR=off` decides the mode instead, so the switch is
disabled and names the variable; an unreadable file keeps the check on and says so. Read failures
show a diagnostic code from `packages/protocol/src/errors.ts` and a retry.

The row has one description, matching the other rows. On, it states the real coverage and limits:
irreversible commands, agents other than Claude only when they ask permission, and that this is not
a sandbox. Off, it states what happens instead. Examples sit in the row's info tip. A second line
appears only for the environment variable, an unreadable file or a failed request.

`settings-section.browser.test.tsx` covers on/off, the confirmation, the environment and
unreadable states, failure codes and retry. The wire contract lives in
`packages/protocol/src/dangerous-commands.ts`; host behavior lives in
`packages/server/src/features/safety/dangerous-commands`.
