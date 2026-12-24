# Vendored fastlane toolchain

This directory holds Amble's bundled Ruby + fastlane payload so **Publish** works on a
computer with no Ruby installed. Everything here except this README is generated and
git-ignored; do not edit the payload by hand.

## Layout the host expects

```
toolchain/fastlane/
  ruby/            portable Ruby (bin/, lib/, ...)
  gems/            GEM_HOME containing fastlane and its dependencies
  bin/fastlane     POSIX launcher
  bin/fastlane.bat Windows launcher
  LICENSES/        aggregated license texts for Ruby, fastlane, and every gem
  VERSION          fastlane version, Ruby version, platform, and build metadata
```

`packages/desktop/electron-builder.yml` copies this directory to `fastlane/` under the
app's resources, and the desktop process exports `AMBLE_TOOLCHAIN_DIR` pointing at it.
The server resolves `bin/fastlane` (or `bin/fastlane.bat` on Windows) ahead of `PATH`;
when the payload is absent, store submission falls back to a system fastlane and the
wizard still offers its one-tap install.

## Building the payload

Run the vendoring script on each target platform before `electron-builder` packages:

```sh
node scripts/vendor-fastlane.mjs --ruby-dir <portable-ruby>
```

`--ruby-dir` is the supported path: build a relocatable Ruby once per runner, then let the
script install fastlane into `gems/`, write the launchers, and collect licenses. The
alternative is to pin a downloadable Ruby archive in `scripts/fastlane-toolchain.json`;
the script fails loudly when neither is provided.

- **macOS / Linux** — `ruby-build` produces a relocatable interpreter:

  ```sh
  gem install ruby-build
  ruby-build 3.3.12 "$RUNNER_TEMP/amble-ruby" -- --enable-load-relative
  node packages/desktop/scripts/vendor-fastlane.mjs --ruby-dir "$RUNNER_TEMP/amble-ruby"
  ```

- **Windows** — supply an independently verified relocatable Ruby matching the
  source pin, then point at it. The current source has no verified portable
  archive URL/checksum; a system Ruby installation does not establish portability:

  ```powershell
  node packages/desktop/scripts/vendor-fastlane.mjs --ruby-dir "$env:RUNNER_TEMP\amble-ruby"
  ```

The versions in `scripts/fastlane-toolchain.json` (`fastlaneVersion`, `rubyVersion`) are the
pins; bump them together in one change and rebuild every platform.

Vendoring dereferences the Ruby tree and fails when any link remains in the payload, because
the release payload audits reject filesystem links. The macOS CI step also checks
`find toolchain/fastlane -type l` before building.

## CI wiring and signing

The end-to-end macOS procedure, including the workflow edit, the payload-audit allowance,
and the signing verification, is the
[fastlane integration (macOS) runbook](../../../../../../docs/releases/fastlane-integration-macos.md).
The summary below covers the remaining platforms.

Add the vendoring step to each platform job before the packaging step, in the same tree
that `electron-builder` reads:

- Windows: `foundation-windows-test.yml`, before `package-foundation-windows.mjs`.
- macOS: `foundation-macos-test.yml`, before `build:desktop:mac:updates`.
- Linux: `foundation-desktop-release.yml` (the `linux` job), before
  `build:desktop:linux:updates`.

Signing and audit notes:

- macOS signs the `.app` bundle recursively, which includes the vendored Mach-O binaries
  under `Contents/Resources/fastlane`. Keep the existing `codesign --verify --deep --strict`
  and `xcrun stapler validate` gates; if notarization rejects an unsigned Ruby helper, add
  the offending path under `mac.binaries` in `electron-builder.yml`.
- Windows needs no Authenticode on the payload for it to run, but the release signing job
  may sign the Ruby/fastlane executables if the publisher identity should cover them.
- The payload-audit helpers (`audit-foundation-macos-payload.mjs`,
  `package-foundation-windows.mjs`) freeze the app's bytes. Extend them to account for
  `fastlane/` and `LICENSES/` so the audit stays an exact-match gate.

## Licensing

The payload is redistributed under fastlane's MIT license and Ruby's license, plus the
licenses of every bundled gem. `LICENSES/` is generated from the installed gem tree and
must ship with the app; `legal/third-party-notices.txt` describes the bundle.

The collector preserves top-level Ruby notices and recursively preserves each installed
gem's license and notice files, including names such as `MIT-LICENSE` and nested vendor
licenses. It refuses linked notice sources. A NOTICE alone does not satisfy the missing
license-text inventory check; the inventory is attribution evidence, not redistribution
approval for a gem or an excluded asset.

Default gems can be represented by specifications and loose standard-library files rather
than an installed gem directory. Missing text stays recorded until an independently
reviewed mapping binds the actual payload to its exact upstream version and license
bytes. Do not assign Ruby's license to every dependency or replace upstream exceptions
with a generic bundle license.

The pinned terminal-notifier 3.1.0 source includes one Apple Terminal icon excluded from
its MIT grant. Vendoring replaces only that exact reviewed image with the tracked,
owner-supplied Amble desktop icon, retaining filenames, notification code, plist references
and upstream license text. A separate notice identifies Amble's artwork and its EULA.
Unknown gem versions, image bytes and links fail preparation. Apply this recipe only to a
new independent stage; changed nested-app resources require fresh signing, payload
inspection and an actual notification check before release acceptance.

## Exact-cache neutral macOS preparation

For the reviewed Ruby 3.3.12 / Fastlane 2.242.0 cache recipe, use a fresh owned
neutral source/build/install/HOME/TMP directory and `--disable-install-doc`.
The source/build archives, metadata and compiler bindings are operational inputs;
do not copy their caches into the application. Preserve every original archive.

`AMBLE_FASTLANE_REQUIRE_CACHE=1` requires all explicit cache arguments, the exact
`gem-lock.json` and helper SHA256, a nonexistent absolute child home, and
`--public-doc-policy-dir scripts/fastlane-policies/ruby-3.3.12-fastlane-2.242.0`.
The initial verifier, installers and Fastlane smoke use scoped environments.
Default noncache behavior is unchanged. Never silently upgrade a transitive gem.

The policy checks every original document first, omits eight exact reviewed
non-runtime files, transforms three retained public examples, preserves seven
original licenses and the debug acknowledgement, adds one attribution NOTICE,
then runs the full original collector and payload audit. No scanner exception is
created. A missing input, changed byte, new finding or failed smoke rejects prep.

See [the narrow recovery procedure](../../../../../../docs/releases/mac-native-packaging-recovery-20261011.md).

The exact-cache helper preserves `--norc` as a supported install-command option:
`ruby -S gem install <exact-local-archive> --norc --local ...`. The pinned CLI
rejects `--norc` before `install`. Fresh explicit HOME/TMPDIR/GEM_HOME/GEM_PATH,
GEMRC=/dev/null and no inherited Ruby/plugin settings remain mandatory. Actual
interpreter regressions use an inert synthetic local Gem and owned poisoned
configuration; they do not qualify the real Fastlane payload.
