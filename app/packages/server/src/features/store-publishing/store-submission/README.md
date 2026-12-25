# Store submission (fastlane)

The existing Session adapter now applies the host's default-Owner Publish rule,
including explicitly permitted Developer access within approved workspace roots.
An async request scope rechecks that original project before each process launch;
credential and project-file writes recheck live publishing authority. Outgoing
results retain their permission boundary. Installation and CLI login remain owner
actions. Configuration, commands, confirmations and platform support keep their
existing owners; this policy does not sandbox trusted Developer code execution.

Uploads a user project's own signed build to Google Play or App Store Connect.
`planStoreSubmission` decides readiness and returns either one plain-language reason and
next step, or an exact `fastlane supply` / `fastlane deliver` command.

The only writes into the user's project are the two the wizard asks for explicitly: store
credentials under `.amble/store/` (or `.amble/store/` from earlier builds), and the app identity in `app.json`. The build and upload
commands never edit the project. Credentials stay host-local: the Play service-account JSON and
the App Store Connect API key JSON are passed as file paths, and the service-account path
travels through the environment, never the argument list.

- Android: `supply` uploads an `.aab`/`.apk` to a track with a release status.
- The release wizard accepts optional `androidRelease` options: internal, alpha,
  beta or production, with draft or completed status. Defaults remain internal
  draft. Inspection echoes the destination and safely known static metadata;
  execution forwards the same options to Fastlane and echoes the completed
  destination. iOS rejects Android options. No listing or audience settings are
  changed, and Google Play review still applies to submitted releases.
- iOS: on a Mac, fastlane `build_app` archives and exports the App Store `.ipa` with
  automatic signing, then `deliver` uploads it with an ASC API key and leaves listings
  untouched (`--skip_metadata --skip_screenshots`). gym has no ASC key option, so signing
  is enabled through `xcodebuild -allowProvisioningUpdates` (`GYM_XCARGS`) and the Mac must
  be signed into Xcode; the key is only used for the upload. A non-Mac host is told a Mac
  is required.

`planRelease` wraps that into the wizard's Source → Check → Confirm flow. It honors the
source choice first: _push uncommitted work_ emits git add/commit/push steps (skipped when
there is nothing to push), _current tree_ emits none. The add step excludes `.amble/` so the
host-local credential files can never be staged. Android then bumps `versionCode` (when
`app.json` is present), runs `expo prebuild` when needed, and builds with the platform's
Gradle wrapper: `./gradlew` on POSIX, and on Windows the wrapper main class through Java
(`java -classpath gradle/wrapper/gradle-wrapper.jar org.gradle.wrapper.GradleWrapperMain
  bundleRelease`) because the generated `gradlew.bat` cannot launch without a shell. A project
without a release signing config is refused rather than built into a debug-signed bundle. iOS
builds with `build_app` on a Mac and is refused elsewhere. Every unmet requirement collapses
to one plain-language reason and next step.

The connected-Mac preview handoff composes the same Publish sheet with a current-tree
source lock. The client verifies synchronized source before opening that review, then
keeps the selected Mac/workspace and prevents restoring a different remembered branch.
Ordinary Publish source choices and preferences remain unchanged. A sync receipt does
not establish compiled artifact provenance or skip release review, setup or confirmation.
See the [connected-build guide](../connected-build/README.md).

`buildReleasePrerequisites` turns the same gathered facts into the full checklist the wizard
shows, so the sheet lists every requirement (identity, git source when pushing, fastlane,
credentials, platform build) instead of only the first blocker. A missing fastlane advertises
a one-tap `install` recipe only when the host has the matching package manager: `fastlane-brew`
on macOS with Homebrew, else `fastlane-gem` with Ruby. `installStoreTool` runs only those fixed
recipes through the injected environment; the client never sends a command, and the
`publish.store.install.request` message requires `confirm: true`.

fastlane is resolved before it is probed or run. When `AMBLE_TOOLCHAIN_DIR` points at the
vendored Ruby + fastlane bundle that ships with the desktop app (`fastlane-toolchain.ts`),
both its launcher and its platform-specific Ruby executable must be present. That
copy wins over `PATH` and its `GEM_HOME`, `GEM_PATH`, and `PATH` travel into every
invocation, so a machine with no Ruby still uploads. Absence is normal: a dev daemon or a
build without the payload falls back to `fastlane` on `PATH`, and the install recipes stay
as the last resort. See
[ADR-002](../../../../../../../docs/architecture/adr-002-bundled-fastlane-toolchain.md).

`saveStoreCredential` backs the wizard's paste field. It validates the JSON and the fields the
store API needs, then writes `<cwd>/.amble/store/play-service-account.json` or
`asc-api-key.json` through the injected `writeStoreCredential` adapter. Signing credentials
and web provider tokens use the same adapter. Save once and existing publishing owners reuse
the files automatically; no new login, account or secrets service is required. The key stays
in host-local files and is never logged or sent to a Amble database. Only the result returns.
`.amble/` is excluded from every commit the planner makes.

The adapter rejects directory symlinks/junctions and linked, hard-linked or nonregular
destination/ignore files. It preserves existing `.amble/.gitignore` rules. New/re-saved
credentials use private empty staging files, checked descriptors and replacement, with
0700 directories/0600 files on POSIX, removal of macOS extended ACLs, and a protected
current-user-and-SYSTEM DACL on Windows.
Windows ACLs are set and verified before credential bytes are written; failure has no
unprotected fallback. Filesystem/ACL failures return the redacted diagnostic
`STORE_CREDENTIAL_STORAGE_UNSAFE`. Existing untouched credential files retain their old
file permissions until re-saved; there is no background migration or new read-time setup.
Path identity checks detect changes before writing/replacement but do not eliminate the
last path-based rename race against a hostile local writer. Software running as the same
OS user or an administrator remains able to access the keys. Project admission and live
publishing authority stay with the existing host/session owners. See
[implementation and evidence](../../../../../../docs/security/store-credential-storage-2026-10-16.md).

`saveAppIdentity` backs the identity helper's text field. It validates the value as a
reverse-DNS package name (Android) or bundle identifier (iOS), then sets `expo.android.package`
or `expo.ios.bundleIdentifier` in the project's `app.json`, preserving the rest of the Expo
config. A missing or malformed `app.json` returns a plain-language invalid result instead of
creating or clobbering the file. A project whose identity lives in `app.config.js` cannot be
edited here; the fix text says so.

Default readiness reads static `app.json` without running Expo or project config.
When `app.config.js` or `app.config.ts` exists, its overrides remain unknown unless
the request has `allowProjectCode: true`. The client sends that flag automatically
when the user opens Publish or Release tools, and for relevant checks while the
screen is visible. No separate configuration button is required. Hidden prefetch
and refresh stay static. Confirmed release and action execution still resolve
dynamic configuration under their existing permission and project admission.
Hosts advertise `storePublishStaticInspection`; clients skip hidden inspection on
older hosts and check when the screen opens. Older clients can still inspect static
projects on new hosts and need an update to send the configuration-evaluation flag.
Android build-tool readiness needs a
JDK and the Android SDK (`ANDROID_HOME`/`ANDROID_SDK_ROOT` and a working `java`); the
project's Gradle wrapper is only required once `android/` exists, so a project that still
needs `expo prebuild` is not blocked by a wrapper it has not generated yet. Android release
signing is accepted whenever a `signingConfigs` entry points at a keystore other than
`debug.keystore`, whatever the entry is named (`release`, `ambleUpload`, ...); the template's
debug fallback still fails closed.

The host advertises `server_info.features.storePublish`; the client hides the Publish
button for older daemons. The checklist is an optional part of the inspect response, so an
older client still reads the ready/blocker payload.

This is store submission only. Producing a signed artifact, and authorizing a public
release, stay separate owner-controlled steps (Package 43). `runStoreSubmission` takes an
injected runner so process authority remains with the host. The session RPCs and the wizard
UI are wired.

## Curated fastlane actions and publish targets

`fastlane-actions.ts` is a closed registry of 14 fastlane actions. Each declares a fixed
parameter set, a risk class and a command builder that refuses a missing credential, artifact
or signing repository. The client sends an action id, never a command (ADR-0021); an
undeclared parameter or unknown id is refused before any process starts. `publish.manage`
gates every publish operation, and a tagged migration preserves publishing for principals
enrolled before the permission existed.

Two facts keep the actions usable rather than merely runnable:

- **Readiness before Run.** `action-readiness.ts` turns the registry's `requires` into one
  plain-language line per action, so the catalog tells the client what this project still
  needs instead of leaving the first Run to discover it. Only provable facts count: identity,
  credential file, signing repository, the artifact the run would use, and the native Android
  project. A screenshot test target is deliberately not checked, because Amble cannot tell a
  project's own test target from a missing one and would refuse a project that is ready. The
  catalog request needs a `cwd`; without one there is no project to report on and no `unmet`
  field is sent, which a client must read as unknown rather than ready.
- **A reporting action reports its answer.** `validate_play_store_json_key`,
  `latest_testflight_build_number` and `google_play_track_version_codes` exist to answer a
  question, so `summarizeActionValue` extracts only a numeric/array `Result:` or a fixed
  credential-validation sentence as the response's `value`, ignoring timing tables. It is dropped rather than shortened when the output carries key material or the line
  is too long to be a value. An action that changes the store never sends one, and the client
  never renders raw process output — the host's failure text can contain stderr.

Beyond mobile, the host also serves:

- `owner-scripts.ts` and `publish-scripts.ts` — an Owner's saved publish scripts and
  version step, stored per project under the daemon home. Only saved ones run, by id.
  `amble.publish.json` and `package.json` (`amble.publish`) only suggest. A saved
  package-manager command stops when `package.json` `scripts` changes. This limits Amble's
  APIs; it is not a sandbox. See
  [ADR-0324](../../../../../../docs/adr/0324-owner-created-publish-scripts-and-more-web-providers.md).
- `desktop-release.ts` — detects the project's electron-builder configuration and runs it,
  refusing a project without one. With `storePublishDesktopOptions`, a run may select
  build targets (Windows, macOS, Linux), signing (`sign` or `skip`) and destination
  (`upload` or `local`). macOS targets are refused on a non-Mac host. Skip-signing removes
  the signing and notarization variables from the child environment and passes
  `-c.forceCodeSigning=false`, `-c.mac.identity=null` and `-c.mac.notarize=false` for a
  macOS build. A local run passes `--publish never` and returns the installers it found in
  the project's output directory. The inspection also reads the project's own `publish`
  provider (so the review can name the destination) and refuses an upload when the readable
  configuration declares none. A config the host cannot read as text (JS/TS) or cannot
  resolve to a provider is reported `opaque` and never refused: the host does not claim a
  destination is missing when it cannot prove it.
  Saved scripts an Owner marked for Desktop replace the builder: inspection
  returns them as optional `scripts`, while legacy `status: manual` directs old clients
  to Custom. A project's `desktop.scripts` selection only suggests; until its commands
  are added, neither they nor the builder run. Without saved Desktop scripts, invalid,
  duplicate or missing IDs in that selection fail closed. Execution uses the existing `publish.script.run` admission and
  project command owner, with no client-supplied command or arguments. See
  [project desktop commands](../../../../../../docs/releases/project-desktop-commands.md).
- `web-release.ts` — detects Vercel, Netlify, Railway, Replit, Cloudflare, Fly.io and
  Surge configuration (the last three only for clients naming `providerCatalog` 2) and reports
  config, CLI, link and saved-token state. Opted-in requests also probe the provider's
  CLI account from the host home directory, without reading its credentials. Vercel,
  Netlify and Railway reuse that login for explicit native-account deployments;
  legacy requests retain saved-token execution. Replit stays guided. Provider tokens
  remain under `.amble/store/` (or `.amble/store/` from earlier builds), and installs use only confirmed declared recipes.
- `web-connection.ts` — session-owned fixed login/link terminals, scoped cancellation,
  duplicate prevention, five-minute expiry and revocation/disposal. The session injects
  current Owner publishing/workspace authority. `web-setup-terminal.ts` composes the
  existing terminal manager; `web-tool-launch.ts` resolves host tools and Windows npm
  shims outside project-relative lookup, without a shell. Provider command definitions
  live in the integration public entries. Setup cannot deploy. Failures carry
  `STORE_WEB_SETUP_DENIED`, `STORE_WEB_SETUP_BUSY`, `STORE_WEB_SETUP_FAILED` or
  `STORE_WEB_SETUP_TIMEOUT`; failed deployment carries `STORE_WEB_DEPLOY_FAILED`
  or the existing unmet-requirement diagnostic. Raw error output is not returned.
- `screenshot-setup.ts` — reports which starter files are missing and writes one at a time,
  never overwriting an existing file (ADR-0021). Guided setup, not silent generation.
- `credentials.ts` — `saveSigningCredential` stores the signing repository config and the
  `match` password under `.amble/store/` (or `.amble/store/` from earlier builds).

Quick start and fastlane links:
[docs/releases/store-submission-fastlane.md](../../../../../../../docs/releases/store-submission-fastlane.md).

## Fastlane tools wiring (2026-09-30)

Curated action execution uses `resolveFastlane`, including packaged Ruby GEM/PATH
environment. `createEnvironment` retains SDK/JDK discovery and caller overrides.
Only a spawn `ENOENT` is classified as a missing tool; arbitrary stderr is never
returned to the renderer. Every failed action carries a fixed diagnostic code and
optional host-authored setup guidance. `action-metadata.ts` stages release notes in
an issued private temporary directory and cleans it up; it never edits project notes.
Supply uses `changelogs/default.txt`, deliver uses `release_notes.txt`, and reporting
recipes use `fastlane run` with fixed key:value arguments.

`resolveActionExecutionContext` rechecks actual native markers, configs, screenshot
output and host tools. iOS snapshot needs macOS/Xcode. Android screengrab requires a
native wrapper/config and authorized adb device; configured custom APK/test paths
remain Fastlane-owned. ImageMagick is probed for framing. `screenshots.frame` runs
`fastlane run frame_screenshots path:<known output> use_platform:IOS|ANDROID` with no
store identity/context. It uses only `fastlane/screenshots` or `fastlane/metadata/android`.
The release planner also uses real wrapper/Xcode markers instead of bare folder
existence, so a starter cannot suppress required native generation.

Registry version 2 keeps all 14 IDs. `catalogVersion` is optional: absent/version1
requests receive only the original parameter enum vocabulary; version2+ may receive
`screenshotPlatform`. Older clients ignore optional diagnostics and starter preview
fields. Old hosts cannot create a reviewed starter via this UI, and Android framing
requires an advertised platform parameter. TestFlight's catalog reports worst-case
irreversible risk for old clients, while the new client derives it from groups.
External groups require What to Test notes before any probe; tester email management
is left to App Store Connect because upload CLI has no such option. Wire fields and
existing drafts are retained, and undeclared submissions still fail closed.

Scaffold previews contain generated templates only, never existing source. Writes
are exclusive and refuse races/existing files. The UI Test target/helper/shared
scheme and Android Gradle dependencies/APK builds remain manual, documented setup.
No arbitrary lanes, plugin execution or new preparation/upload recipes are added.
See the [handoff](../../../../../../../docs/implementation/fastlane-tools-wiring-20260930.md)
for retention, checks and real-device limitations.
