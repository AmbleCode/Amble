# Desktop startup registration

`index.ts` exposes `createOpenOnStartupCommandHandlers`. The existing daemon command
composition injects Electron's login-item API, platform, packaged status and fixed
`process.execPath`. The trusted `paseo:invoke` dispatcher checks the sender before
dispatch or argument access. No remote RPC or new preload permission is introduced.

`get_open_on_startup` reads availability, effective enabled state and OS approval
or blocking. `set_open_on_startup` accepts exactly `{ enabled: boolean }`, registers
or removes the native login item and returns a fresh read. The renderer cannot
select an executable, arguments or registration name. Windows uses the NSIS
installation's stable executable and empty arguments for both read/write, and
updates startup approval. macOS uses the primary app service. Development never
registers Electron; unsupported platforms never call the native API.

Windows supplies the executable path in quotes for both calls. Electron 44.2.0
parses the startup-approval lookup as a command line, truncating unquoted paths
containing spaces and falsely reporting a registered, enabled app as blocked.
The native writer normalizes the quotes; the executable and startup entry stay
the same. See the [read-only reproduction and repair evidence](../../../../../../docs/releases/history/2026-10-07-open-on-startup.md#windows-state-repair).

The OS owns persistence. App launch, Overview reads and unrelated settings edits
never register or re-enable Amble. Silent native failures are reported safely; a
requires-approval or blocked result gives the user its concrete OS recovery.

Desktop-only diagnostic identifiers:

| Code                          | Meaning                                          |
| ----------------------------- | ------------------------------------------------ |
| DESKTOP_STARTUP_READ_FAILED   | Native state read failed                         |
| DESKTOP_STARTUP_SAVE_FAILED   | Native write/readback failed or did not apply    |
| DESKTOP_STARTUP_INVALID_INPUT | Boolean missing/invalid or extra fields supplied |
| DESKTOP_STARTUP_UNAVAILABLE   | Unsupported platform or unpackaged runtime       |

These are local IPC errors, not peer protocol messages. Native error details and
filesystem paths are not returned. Tests use injected native ports and the actual
trusted dispatcher; installed Windows/macOS sign-in acceptance remains separate.
