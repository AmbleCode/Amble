# Provider activation checks

OpenCode's `installUrl` points to `https://opencode.ai/docs/#install`, the official
installation section. Native-account setup advertises the same installation URL.
Amble opens this metadata from the setup header's question mark; opening help does
not execute a CLI, install software or start authentication.

New homes persist unmanaged providers disabled before publishing any catalog.
After the daemon accepts connections, `startInitialProviderChecks` performs the
existing noninteractive installation/authentication checks in the background and
enables only positively authenticated, detected CLIs through the config store.
Missing CLIs, signed-out accounts, unknown authentication and failed checks remain
disabled. Amble AI retains its entitlement owner. Pi and other CLIs without supported status
proof remain disabled until explicitly configured. No login flow is started.

The persisted `agents.initialProviderChecksPending` checkpoint exists only for
new homes and is removed after the checks. Existing configuration never receives
it. Shutdown prevents late activation and leaves interrupted checks pending for
the next startup. Edits made before or during discovery are preserved, including
an enable-then-disable choice. `initial-defaults.ts` accepts injected persistence,
checks and config-change subscriptions; bootstrap owns its disposal. See
[the implementation record](../../../../../../docs/implementation/provider-defaults-20261013.md).

`index.ts` owns a session-scoped setup controller. ProviderCatalogSession supplies
the configured provider's actual availability, inherited base and effective runtime
settings through ProviderSnapshotManager. The additive `provider_setup_request`
RPC accepts check/login/cancel and requires `daemon.manage` in both directions.
Clients cannot supply commands, environment variables or URLs.

Codex and Claude use their native status commands and browser login commands, with
the same configured command arguments and environment as the provider. Browser login
opens on the host computer, where the CLI owns its OAuth callback and credentials.
No credential files or raw CLI output are transmitted. Status probes are bounded;
login expires after three minutes and is deduplicated per provider within the session.
Other providers' checks and logins can run concurrently. Cancel affects only its
provider; session disposal terminates every owned login. Polling probes credentials
while login is running and retires the process once authentication is observed.
Catalog observation can stop or restart without disposing this
controller; only final session teardown cancels it. Closing during a pending check
prevents a late login spawn.

Configured key profiles use the explicit runtime key through
`integrations/provider-keys/index.ts`, without CLI status or login fallback.
ProviderSnapshotManager supplies a source only when its saved-key metadata belongs
to the inherited agent. Claude/Codex use protected first-party model endpoints;
custom endpoints with unknown authentication requirements cannot prove acceptance.
OpenRouter, Hugging Face and DeepSeek use their credential-only GET routes, for Pi
or OpenCode sources with those issuer IDs. Other sources, including Zen/Go, report
authentication as unknown: public model metadata cannot verify a key. Rejected,
empty, malformed and unavailable replies remain unverified. No inference or budget
management request is made. Provider output, credentials and transport details never
enter setup responses. Actual installation and subsequent catalog discovery remain
separate checks. Existing key storage, redaction, RPC admission and permissions are
unchanged. The onboarding implementation record lists exact routes and evidence.

Windows availability and provider launch share the executable resolver. npm's native
executable forwarding shim (used by OpenCode) resolves to its literal `.exe` target;
arguments pass directly to that executable. The resolver accepts the complete known
wrapper only, rejecting extra commands, environment-expanded targets and missing
executables. It does not evaluate batch code to discover an installation. The
September 13 correction and installed OpenCode version probe are recorded at repository
root in `output/opencode-detection-20260913/checks.md`.

Native account adapters expose optional check/login/cancel through the actual configured
client, including derived profiles. Copilot requires fresh native user authentication;
OMP supports the discovered Anthropic, Codex and Google OAuth services; legacy
OpenCode supports OpenAI ChatGPT browser OAuth on non-Windows hosts. Pi has no
pinned native RPC login/status method and remains unsupported for managed activation.
Other providers retain their availability check and official setup guide.

## Installation discovery (2026-10-21)

`ProviderSnapshotManager.resolveProviderSetup` prefers the configured client's
optional `checkInstallation`, forwarded through derived profiles and the OpenCode
runtime client. OpenCode uses the public `checkProviderInstallation` helper in
`installation.ts`: it resolves the saved launcher and effective environment, then
calls `findExecutable` with `probe: false`. Discovery reads executable metadata
without running the provider, its arguments or a lookup shell. Windows retains
the existing PATH/WinGet search and complete supported-shim validation. Other
clients retain `isAvailable` as the fallback.

This is launcher discovery only. Runtime availability, authentication, model
refresh and readiness keep their existing checks. The ten-second setup deadline
is retained; a timeout or unexpected lookup error fails the check rather than
becoming a missing installation and enabling install consent. No setup inspection
starts installation. The source diagnosis, retention map and pending installed-VM
acceptance are in the
[installation-check record](../../../../../../docs/implementation/provider-setup-install-check-20261021.md).

`NativeAccountController` owns the dedicated native setup instance, cancellation,
three-minute deadline and sanitized status. Native login must complete before the
host records proof. Successful proof remains available through account activation
and the fresh catalog check; sheet cancellation or final session disposal closes it.
OMP device login exposes only validated HTTPS verificationUrl and bounded uppercase
userCode while running, clearing both on success, failure or cancellation. Browser
opening is injected by the host; arbitrary native URLs/instructions are rejected.
No credentials or native auth files cross the RPC boundary.

`verify-account` checks the same native setup proof and a freshly selectable catalog.
New managed profiles start disabled, and settings patches cannot set private proof
flags or substitute account homes. OMP/OpenCode persist a host-owned successful-login
checkpoint; Automatic identity is granted only after catalog verification. Pools for
multi-service CLIs include the selected service. Stored OAuth or a public model list
alone cannot verify a managed login. See the provider extension record and each
adapter's pinned native contract for the supported flows and denial cases.

Command references: [Claude CLI](https://code.claude.com/docs/en/cli-usage),
[Codex CLI](https://developers.openai.com/codex/cli/reference),
[OpenCode authentication](https://opencode.ai/docs/cli/), and
[Pi authentication](https://github.com/badlogic/pi-mono/tree/main/packages/coding-agent).
Tests use fake CLI processes; live third-party OAuth and physical devices require
interactive verification by the account owner.

## Amble Cloud computers

A daemon with the cloud runtime configured (`AMBLE_CLOUD_*`) never starts a native sign-in.
`login` degrades to a status check and any state that would offer sign-in returns
`canLogin: false` with a pointer to API keys (`hosted-login-policy.ts`). A subscription
login completed there would store its refresh token on Amble-operated storage. Existing
signed-in accounts, saved API keys and sign-in on the person's own computer are unchanged.
A person can still run a provider CLI's login in a terminal on the VM; this policy covers
Amble's own sign-in flow, not the shell.

## Amble Cloud computer images

A cloud computer image that ships agent CLIs names them in `AMBLE_CLOUD_PREINSTALLED_PROVIDERS`
(comma-separated provider ids). On a new home those providers are switched on once found, without
waiting for a sign-in. The variable is ignored unless `AMBLE_CLOUD_COMPUTER_ID` is set, and the
usual rules still hold: existing configuration and edits made by the person are never changed.
