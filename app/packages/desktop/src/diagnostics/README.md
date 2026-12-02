# Desktop security and readiness diagnostics

`sandbox.ts` interprets the Linux package launch marker and Chromium's
`--no-sandbox` switch. The marker is set by `scripts/linux-sandbox/launcher.sh`;
the command returned to the trusted renderer is read-only. The fallback keeps
older Linux installations launching when neither namespace isolation nor a
usable SUID helper is available.

`mac-permissions.ts` reads Electron's Screen Recording and Accessibility status
without prompting. The Quartz input helper has a separate process identity; its
trust is reported as **Not checked** because Electron cannot prove that grant.
Opening a fixed System Settings pane is a separate, validated command.
