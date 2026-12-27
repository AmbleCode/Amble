# Read-only local client connection

`@getpaseo/server/local-client` exports `readDaemonInstance`, `readOwnerEndpoint` and
`resolvePaseoHome` for an explicitly selected local Amble home. It reuses the existing
PID-lock owner, starts no process, and does not import daemon bootstrap or provider setup.

A consumer connects to the owner endpoint the running host publishes (a private Unix socket or
Windows named pipe). That connection is the owner proof: there is no file token. Read the
endpoint again for each connection attempt and fail closed if it is absent. A TCP listener is
never local owner authority. Do not expose the home or raw errors to a webview.

The VS Code companion owns its injected Node WebSocket/socket transport and its disposal. The
host retains authentication, permissions and agent lifecycles. The module tests use isolated
temporary PID fixtures; they never read a user's real Amble home.
