# Host-managed provider installation

The daemon owns fixed CLI provider installation for a selected host. `index.ts`
exports the shared installer, six default pinned recipes, preparation and the host service.
Desktop's trusted-window IPC remains a same-machine adapter to this core. Remote
clients use `provider.install.status/start/cancel`; the host advertises the optional
`providerInstallation` feature bit. Older peers continue to pair, use existing CLIs
and report missing binaries without an automatic installation path.

Requests accept only the fixed recipe ID. The central authorization map requires
`daemon.manage` for every request and response. The host keeps one install queue,
scopes status/cancel to the authenticated session, and cancels its pre-activation
work on session cleanup or permission revocation. Status contains fixed progress
phrases and codes, never installer output, paths, commands or credentials.

An owner may request `status` with `includeUpdates` to inspect the selected host's
installed CLI versions. The host runs a bounded `--version` probe for the six fixed
recipes and returns only a parsed version, source class and whether a bundled
update is available. This is not a registry latest-version check. A
custom command has no automatic update action. An explicit `start` with `update: true`
rechecks eligibility and prepares the bundled version. For a system CLI this installs
a separate Amble-managed copy and selects it for new sessions; it does not overwrite
the system binary or stop running sessions. A Amble-managed override may be replaced.
The Claude Code recipe is pinned to 2.1.354, the version the pinned Claude Agent SDK
bundles and the oldest that runs Opus 5.6 and Sonnet 5.6. `recipes.test.ts` fails when
the pin falls below the oldest version that can take MCP servers from the host
(`CLAUDE_MCP_SERVERS_VIA_INITIALIZE_MIN_VERSION`, 2.1.326). It also retains native Mods and Opus 5.5 support. The Claude model
manifest gates Opus 5.5 by the selected host's CLI version. Updating a CLI alone
does not add a model to an older Amble host's catalog; the host build must include
that manifest entry.

The sidebar keeps update progress and the verified result visible. Its UI retention
map and source validation limits are in the
[progress record](../../../../../../docs/implementation/cli-update-progress-20261018.md).

Each computer's **Settings > AI & agents > Providers** page offers **Automatically update
provider CLIs** (its only place in the app; Overview no longer shows it), an owner-only boolean
saved as `daemon.autoUpdateProviderClis`, defaulting to true (owner decision 2026-11-16; an
explicit false is kept). It is a host preference in `daemon-config-store.ts`, so it is
reported, patched and reloaded there. Its optional mutable
config field advertises support; older hosts omit it and newer clients hide the
toggle. `automatic-updates.ts` owns a daemon-lifetime controller, activated by the
bootstrap through `HostProviderInstallation.startAutomaticUpdates`. It checks when
enabled or started with saved consent, then every 5 hours while the daemon runs; the
last check time and result are persisted so a restart waits for the remainder of the
interval and Settings shows the previous result. A restart into a build with other pins
checks at once, and a loaded chat does not hold an Amble copy of Claude Code that is too old
for the host to start.
It uses two paths, chosen per installation:

- **CLIs the person installed (`system`)** update through the provider installation
  contract (`paseo-system-updates.ts`), the same update the manual Update button runs: only
  when the provider declares an update and its own check reports one `available`. The core
  updates go forward to the provider's release, so they never downgrade a CLI that is newer
  than Amble's pin. Claude Code, Codex, Pi and Oh My Pi report a check. OpenCode (v2) and
  Copilot declare an update command but no check, so Amble checks for them: the CLI on PATH
  must come from the npm package (`@opencode/cli`, `@github/copilot`, found beside the
  executable), and the registry's `latest` must be newer with the same major. OpenCode's
  version must also match the package's `package.json`. Copilot's need not: its updater
  replaces the native binary or runs a newer download and leaves `package.json` behind.
  Otherwise nothing runs and the status lists the CLI as skipped, not failed (other install
  method, unreadable version, new major). After the update the version is read again; unchanged or a different major is
  reported as a failure.
- **Amble-managed installs (`managed`)**, including the managed Oh My Pi revision refresh, use
  the pinned recipe queue with download verification and rollback. The pin only moves
  forward. OpenCode v1 (managed or system) stays on its fixed legacy recipe and never moves to
  v2 automatically.

So the setting keeps Amble's own copies at the build's pin. Moving them to the provider's newest
release is approved (ADR-0446 decision 3, 2026-12-22) and not built yet.

Missing, disabled and custom installations are left out. An available update waits while the
CLI has a loaded session, including one of a custom provider that extends it, and is listed as
skipped. Sessions started outside Amble cannot be seen.
One update runs at a time: a pinned install or any core update delays the check by a minute.
Consent is host state, so revoking an unrelated session does not stop it. Turning the setting
off cancels a pinned job (a download still being prepared is discarded) and stops further
updates; a core update already started cannot be aborted short of shutdown, so it finishes
and nothing else starts. Shutdown disposes the config listener and timer. Failures are
reported with the provider and retried at the next 5-hour check, never in a loop.
Diagnostics use fixed codes rather than process output. No real CLI is installed by the
source tests. See [the 2026-11-27 record](../../../../../../docs/implementation/provider-cli-auto-updates-20261127.md).
Activation still checks the exact configuration snapshot, and the update job reaches
`installed` only after the newly selected CLI reports the intended version. A failed
post-activation check restores the previous override only if it still matches the
value this job wrote; a concurrent edit or uncertain activation retains the prepared
copy. A pending update is invalidated on cancellation, session revocation or shutdown
before it can start installation. Status never runs a custom configured command.

A manual **Update** on an Amble-managed copy never runs the CLI's own updater: it would treat
the copy as a global npm install, and fail or move the copy's program away. The check offers the
pinned version, and Update installs it through the queue above. Copies the desktop app installed
under its user-data `provider-tools` are recognised by the same receipt. A copy with a receipt
whose program file is gone counts as needing an update, so Update or setup repairs it.

New managed copies carry a private receipt naming the provider, version and exact
command. Pre-receipt copies are recognized only when canonical command paths match
the private runtime and the locked package's declared bin. An arbitrary path under
`provider-tools` is treated as a custom command.

Fresh managed OpenCode installs select `@opencode/cli@2.1.2` and use
`provider-tools/opencode-v2-data` as `XDG_DATA_HOME`. This directory is stable
across CLI replacement and separate from existing shared or v1 storage. The installer supplies an
optional environment default to both host activation adapters; explicit
`XDG_DATA_HOME` wins, and an existing command or explicit `OPENCODE_DB` prevents
the new default. Update jobs retain the previous storage location. Existing
databases, credentials and conversations are never copied, migrated or deleted.
The isolated installation has its own history and may need a new sign-in through
the existing setup owner. Existing schema conflicts receive recovery guidance;
there is no automatic reset or storage cutover. See the
[storage compatibility record](../../../../../../docs/implementation/opencode-storage-compatibility-20261022.md).

Existing OpenCode 1.x installations retain the fixed `opencode-ai@1.18.30`
update target and separate `opencode-v1.json` lock. Manual and saved automatic
updates choose that target from the inspected installed major; they never offer
an implicit v1-to-v2 history cutover. Before preparation, an OpenCode update
rechecks the host's major and managed/system source against its selected recipe.
Unknown, custom or changed selections fail before downloads. The private legacy
selector is valid only for OpenCode update jobs and is not a client request field.
Pre-receipt `opencode-ai` copies remain recognizable through their exact locked
package and binary. The public default recipe list still contains one OpenCode row.

Oh My Pi's fixed recipe also carries a private installation revision for reviewed
dependency refreshes that keep the CLI version. A recognized managed copy at the
same CLI version with an older or missing revision is eligible for the existing
owner update action and saved automatic-update consent. Current/newer revisions,
newer CLI versions, and equal-version system/custom commands remain unchanged.
The host validates receipt revision metadata and binds it to the recognized
provider, exact command and probed CLI version. Revision metadata stays off the
public status contract. Preparation writes the current revision to the private
receipt; updates verify it after activation and use the existing conditional
rollback if verification fails. A concurrent configuration edit is never overwritten.

`prepare.ts` uses the shared `tool-runtime`'s checksum-verified Node archive,
private isolated npm environment and bundled registry-integrity locks. The daemon
build copies locks to `dist/server/features/providers/provider-install/assets`; the feature
reads them adjacent to its compiled source. It runs only the fixed package recipe
after private Node and npm `--version` checks, then checks the installed provider
with `--version`. Progress names Node.js/npm preparation and checking before the
provider install. System Node/npm are not required or modified. Activation rechecks the provider override and preserves
other provider settings. A custom command is never overwritten. Once activation
is sent, a prepared path is retained because the outcome may be unknown.

Unit fixtures perform no provider sign-in, inference, live install, daemon restart
or user configuration change. A separate isolated Windows smoke installed the exact
OpenCode 2.1.2 graph, materialized its declared native executable from a locked
platform package, and checked authenticated loopback metadata with SDK 2.0.10.
It used fixture homes/configuration and terminated its owned process tree and port.
Evidence is under `output/opencode-v2-default-20261022/native/` at repository root.
This does not establish provider sign-in, inference, installed-app acceptance or a
public release. Installed Mac/Windows packaging, remote connection, offline recovery
and previous-peer acceptance remain release checks.

## Specific installation failures (2026-10-17)

`failures.ts` owns the client-safe code and recovery message. The shared
`tool-runtime` keeps only fixed download-status, filesystem, network, certificate
and npm reason codes; arbitrary process output and exception text never enter
status. `prepare.ts` adds stage-specific fallbacks for runtime, bundled assets,
package setup, binary validation, launch and receipt failures. `installer.ts`
distinguishes connection, configuration, activation and verification failures.
Unknown failures remain explicit about the unknown cause instead of assuming a
connection problem. Cleanup cannot replace the original preparation error.

The session adapter uses the public `providerInstallFailure` entry for rejected
install RPCs. The existing protocol accepts these string codes without a schema
change: job messages remain at most 160 characters and codes at most 64. Fixed
recipes, management grants, queue ownership, cancellation, conditional rollback
and retention after uncertain activation keep their current owners. Private
Node/npm preflight remains part of `prepare.ts`, before the package install.

Recovery presentation, the retention map and input-bound verification limits are
in the [error record](../../../../../../docs/implementation/provider-install-errors-20261017.md).

## Installation preflight classification (2026-10-21)

`ProviderInstaller.run` now leaves the connection stage before the initial
`host.check`. A failed installation check uses `PROVIDER_INSTALL_PREFLIGHT`;
`PROVIDER_SETUP_TIMEOUT` maps to `PROVIDER_INSTALL_CHECK_TIMEOUT`. Both ask for
**Check again** before another install. Failure to connect still uses
`PROVIDER_INSTALL_HOST_UNAVAILABLE`. Fixed safe reasons retain their existing
classification, and arbitrary exception text never enters public status.

The desktop same-machine adapter performs `host.check` through the setup RPC,
whose OpenCode client now supports metadata-only launcher discovery. The daemon's
direct installation-host `check` also opts into this discovery for OpenCode;
other providers keep their existing check. Preparation still verifies private
Node/npm and the prepared provider with `--version` before activation, and update
inspection still checks the selected version. Discovery alone cannot prove
sign-in or model readiness. This change adds no UAC
or administrator-install mechanism. Scope, consent, queue ownership, cancellation,
custom-command protection and uncertain-activation retention remain unchanged.
See the [source and acceptance record](../../../../../../docs/implementation/provider-setup-install-check-20261021.md).

Fresh OpenCode v2 preparation runs the bundled npm lock with lifecycle scripts
disabled. A Amble-owned bounded local materializer selects a compatible locked
native package already installed by npm, verifies package identity and file
boundaries, then replaces the CLI placeholder through an owned staging file.
There is no upstream postinstall or executable-download fallback. x64 uses the
locked baseline package; ARM64 and Linux libc selection retain their matching
packages. Performance and installed-platform acceptance remain separate gates.
Existing version probing, receipt creation, activation and rollback still own
installation success. Cancellation or copy failure discards the prepared copy.
Generated provider manifests strip inherited lock-root script approval; existing
v1 update recipes and saved storage are unchanged.

Amble-created terminals append the managed Node.js/npm runtime directory and the npm
`.bin` directory (the `opencode` launcher) of the configured managed OpenCode install
to that terminal's PATH. They are appended, so a user's own Node, npm or git keeps
priority. Only the terminal process environment changes: never the machine or user
PATH, the registry, shell profiles or the daemon's own environment. The daemon
computes the entries (`terminal-path.ts`), a caller cannot supply them, and absent
directories are skipped.

The install root is the `provider-tools` directory that holds the configured command. The desktop installer writes under the app's user-data directory (`%APPDATA%\Amble Foundation` on Windows), which differs from the daemon home, so `terminal-path-roots.ts` consults the home destination first and then the destination derived from the command itself, de-duplicated, with the same containment and existence rules.

Validation and ownership for the terminal-only managed PATH are recorded in [the October 25 handoff](../../../../../../docs/implementation/terminal-managed-path-20261025.md). New terminals read the current selection; existing terminals retain their environment. Unknown/malformed or cross-install commands add no directories.
