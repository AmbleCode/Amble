# Web access status

`WebAccessSettingsSection` composes the existing local-owner switch and paired-client
read-only projection. The boolean is the host owner's permission, independent of
the mutable relay configuration and connection health. Allowed permission does not
prove relay reachability. Status copy describes permission; disabling still uses
the existing confirmation and host authority.

`settings-section.browser.test.tsx` covers pending reads, confirmation, cancellation,
retry, host changes, paired-client read-only access and StrictMode. The themed
`status-copy.browser.test.tsx` loads real locale strings and controls at desktop and
compact widths, checking permission wording without claiming a connection or
writing to the owner endpoint. Server gate and denial behavior remain in
`packages/server/src/features/browser-access/web-access`.

Updated local hosts also return `relayConfigured`. The sole local Web access switch
is on only when permission and relay configuration are enabled. A configured-off
connection can be restored by turning on that same switch through the existing
local enable operation; simply loading Settings never starts a connection. Failures preserve the
permission state, show activation recovery and never claim network reachability.
Older hosts retain their permission-only presentation. Paired-client Settings remain
read-only, with no recovery action that can bypass the host-local authority.

The themed browser suite exercises recovery at390/1200px in both themes and writes
fresh captures to `output/web-access-single-switch-20261010/`; earlier audit captures are
retained. See `docs/implementation/web-access-enable-20261010.md` for the original input-bound
checks, invitation recovery and installed-artifact limits.

See `docs/testing/audit-repairs-20261007-runtime.md` for the repair evidence and the
separate prepared-artifact runtime diagnosis.
