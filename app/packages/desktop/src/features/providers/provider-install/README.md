# Guided provider installation

`index.ts` registers the native `lyre:provider-install` handler and owns shutdown.
Only the trusted app window's main frame can inspect status, approve a fixed recipe,
or cancel its own job. Requests carry provider/host IDs, never commands, packages,
URLs, environment variables or paths. Install and continue is explicit consent.
The native IPC adapter remains local to this computer and continues to verify its
daemon socket/server identity. A selected remote host uses the daemon-owned
`provider.install.*` RPC instead. Both paths call the same installer implementation
exported from `@getpaseo/server/provider-install`.

`host.ts` resolves the managed daemon's local socket, verifies its server identity,
and calls the existing management-gated setup/configuration RPCs. A provider that is
already installed is not reinstalled. Custom launch commands are not replaced.
Activation rechecks the saved configuration and refuses concurrent changes. It
retains other provider settings and uses the installed runtime's path. Existing
provider execution, sign-in and model discovery remain daemon-owned.

The shared installer defaults fresh OpenCode installation to `@opencode/cli@2.1.2`
with stable `provider-tools/opencode-v2-data` storage. This adapter applies the
storage default only without an existing
command or explicit database override, and preserves explicit environment values.
Updates keep their saved storage. No native data is copied or reset; see the
[storage record](../../../../../../docs/implementation/opencode-storage-compatibility-20261022.md).

Existing 1.x installations retain the fixed `opencode-ai@1.18.30` update target.
The daemon's manual and automatic update owners select that private legacy recipe;
ordinary updates never switch native histories to v2. Both app asset directories
retain a separate `opencode-v1.json` lock alongside the default v2 lock. The native
IPC request still accepts only the existing fixed provider/host identifiers.

The daemon feature's `recipes.ts` and `assets/*.json` pin the six baseline providers and every npm dependency
with registry integrity. Node 24.19.0 uses the shared, checksum-verified runtime;
Oh My Pi additionally installs its pinned Bun runtime. Downloads and installation
run only after approval, in a private fresh folder under app-owned provider-tools.
An isolated setup environment excludes inherited account credentials and npm config.
Native or script launchers must pass --version before activation. No system-wide
package install, sudo command, provider login or inference is run by this installer.

The shared `installer.ts` owns one operation at a time. Desktop IPC keeps per-window
status; the daemon keeps per-session status. Cancellation and
window disposal retire pre-activation work and remove its incomplete directory.
Once configuration activation is sent, the installed path is retained even if the
response is lost; deleting it could break a committed host configuration. Successful
installations remain in app storage. Errors expose fixed text, with setup output in
the private installation folder only. `tool-runtime` owns download, extraction and
process-tree cleanup; Marketplace adapts its errors to preserve existing callers.

The shared app setup sheet advances from installation to the existing browser login
and model checks. Codex/Claude have account-status adapters; other baseline providers
still do not report a general account-status contract. Third-party catalog entries
without a reviewed recipe retain their official setup route. Adding a catalog row
is not permission to execute arbitrary installer metadata.

Local evidence: `output/mac-apple-20260912/provider-guided-install/`. All six fixed
recipes from that dated source installed and passed --version in isolated macOS
arm64 folders; that historical result does not qualify the new OpenCode v2 recipe.
The separate `output/opencode-v2-default-20261022/native/` fixture verifies exact
OpenCode 2.1.2 native Windows launch and authenticated loopback metadata through
SDK 2.0.10, with owned-process and port cleanup. Neither result verifies OAuth,
inference, installed desktop integration, other architectures or a public release.
No protocol schema or grant changed.
