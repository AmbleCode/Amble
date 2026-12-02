# Read-only local client connection

`@getpaseo/server/local-client` exports `readDaemonInstance`,
`readLocalCredentialForTarget` and `resolvePaseoHome` for an explicitly selected
local Amble home. It reuses the existing PID-lock and credential owners, starts no
process, and does not import daemon bootstrap or provider setup.

A consumer must use the live instance's exact IPC target. The existing credential
reader returns proof only for a matching listen target. Loopback TCP is not local
owner authority. Re-read proof for each connection attempt and fail closed if it
disappears. Do not expose the proof, home or raw errors to a webview.

The VS Code companion owns its injected Node WebSocket/socket transport and its
disposal. The host retains authentication, permissions and agent lifecycles.
The module tests use isolated temporary PID/proof fixtures; they never read a
user's real Amble home.
