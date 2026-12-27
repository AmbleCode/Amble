# Contributing to Amble

Bug reports, fixes, tests, documentation and extensions are welcome. For a larger change, open an
issue first and describe the problem, so the design can be discussed before you write code.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security
problems privately, as [SECURITY.md](SECURITY.md) describes. For questions and ideas, see
[SUPPORT.md](SUPPORT.md); the [README](README.md) explains what Amble is and where its parts live.

## Prerequisites

| Tool            | Needed for                                                                  |
| --------------- | --------------------------------------------------------------------------- |
| Git             | Everything                                                                  |
| Node.js 24.19.0 | Everything. `.nvmrc` holds the version CI uses                              |
| npm 11          | Everything. CI uses 11.18.0. The application is an npm workspace in `app/`  |
| Windows         | PowerShell. Git for Windows for the shell scripts                           |
| macOS           | Xcode command line tools; full Xcode for iOS builds                         |
| Linux           | A C/C++ compiler, `make` and Python 3 if a native module has to be compiled |
| Android builds  | JDK 21 and the Android SDK (see [app/docs/android.md](app/docs/android.md)) |

## Set up

Run these from the repository root. The commands are the same in PowerShell, bash and zsh.

```sh
npm run install:app
cd app
npm run build:server
npm run build:app-deps
```

`npm run install:app` runs `npm ci` in `app/`, including dependency lifecycle scripts. CI skips
those scripts and runs only the steps it needs. To install the same way, replace the first command
with these, run in `app/`:

```sh
npm ci --ignore-scripts
npm run postinstall
node node_modules/esbuild/install.js
node packages/app/node_modules/esbuild/install.js
node packages/server/node_modules/esbuild/install.js
```

If a terminal or speech feature then reports a missing native module, run `npm rebuild <package>`
for that package. Unless a section says otherwise, the commands below run in `app/`.

Packages consume each other's built output. After changing a shared package, rebuild it:
`npm run build:client` for the protocol and client, `npm run build:server` for the host stack.

## Development servers and ports

| Service                     | Default address                         | Started by                                  |
| --------------------------- | --------------------------------------- | ------------------------------------------- |
| Development daemon          | `127.0.0.1:6768`                        | `npm run dev:server` or `npm run dev:win`   |
| Web and Expo client         | `localhost:8081`                        | `npm run dev:app` or `npm run dev:win`      |
| Desktop development client  | first free port 8081 to 8089 on Windows | `npm run dev:win:desktop`                   |
| An installed Amble's daemon | `127.0.0.1:6777`                        | The installed application. Leave it running |

Do not point development scripts at a daemon you did not start, and do not stop or restart one.
That includes an installed Amble on port 6777 and anything already listening on port 6767: either
may be managing running agents.

`AMBLE_HOME` and `LYRE_HOME` take precedence over `PASEO_HOME`, which the development scripts set.
Unset both before you start a development daemon, or it may use your installed data directory.

### macOS and Linux

```sh
npm run dev:server   # daemon; data in .dev/paseo-home at the repository root
npm run dev:app      # web client; run in a second terminal
npm run cli -- daemon status
```

The desktop development launcher for macOS and Linux (`npm run dev:desktop`) does not currently
run: `packages/desktop/scripts/dev.sh` calls shell functions and a script that are missing. Use the
daemon and web client above until it is fixed.

### Windows

```powershell
npm run dev:win           # daemon and web client
npm run dev:win:desktop   # Electron desktop development client
```

`dev:win` keeps data in a temporary directory, or in `~\.paseo-<name>` inside a Git worktree. Run
the desktop client on its own, not beside `dev:win`, unless you set different ports. Download the
Electron binary once before the first desktop start:

```powershell
npx install-electron
```

## Builds

| Output                    | Command in `app/`                             |
| ------------------------- | --------------------------------------------- |
| Host daemon and CLI       | `npm run build:server`                        |
| Web client                | `npm run build:web --workspace=@getpaseo/app` |
| Android development build | `npm run android`                             |
| iOS development build     | `npm run ios` (macOS)                         |
| Unpacked desktop build    | `npm run build:desktop -- --dir`              |

At the repository root, `npm run build` builds the daemon, the web client and the desktop main
process, and `npm run typecheck` checks the application workspace.

Native mobile features need a development build; Expo Go is not enough.

A desktop build first needs the packaging tools at the repository root, the build-time parser and
the speech runtime for your platform. Run these in `app/`, with your platform in place of
`win32-x64`:

```sh
npm --prefix .. install --ignore-scripts --no-package-lock
npm ci --prefix ../scripts/lib/source-map-policy/tooling --workspaces=false
node packages/server/scripts/prepare-speech-runtime.mjs --target win32-x64 --download
```

The build stops with `DESKTOP_BUILD_PREREQUISITES_MISSING` and the fix when it detects that
something is missing. Official signing keys, store identifiers and release pipelines are not part
of this repository. A build you distribute must use your own name, icons and identifiers; see
[TRADEMARKS.md](TRADEMARKS.md).

## Tests and checks

Run the test files that cover your change, with one worker. Do not run the whole suite locally: it
is large and slow, and CI is the place for broad runs. From the directory of the package that owns
the file:

```sh
npx vitest run path/to/file.test.ts --maxWorkers=1
```

For example, in `app/packages/relay`:

```sh
npx vitest run src/crypto.test.ts --maxWorkers=1
```

Files named `*.browser.test.ts` or `*.browser.test.tsx` in `app/packages/app` need
`--project browser` and a Playwright browser (`npx playwright install chromium`). See
[app/docs/testing.md](app/docs/testing.md).

Before you open a pull request, run these in `app/`:

```sh
npm run typecheck
npm run lint -- <changed files>
node scripts/lint-ratchet.mjs
npm run format:files -- <changed files>
npm run format:check
```

Use the npm scripts so you get the pinned linter and formatter.

The tree still has a lint backlog, so `npm run lint` over everything fails. CI runs
`node scripts/lint-ratchet.mjs`, which fails only when a file has more errors for a rule than
`app/oxlint-baseline.json` allows. Do not add to the backlog. If you fix some of it, run
`node scripts/lint-ratchet.mjs --update` to lower the baseline in the same pull request.

Then run these at the repository root:

```sh
node scripts/check-change-notices.mjs
node scripts/check-licences.mjs
```

## Protocol compatibility

Clients and daemons are updated at different times, so every combination of versions has to keep
working. Read [app/docs/protocol-compatibility.md](app/docs/protocol-compatibility.md) before you
change `app/packages/protocol`.

- An old client must parse messages from a new daemon, and a new daemon must parse messages from an
  old client. Add optional fields; never remove, narrow or newly require one.
- A new feature checks a capability flag once, then either runs or asks the user to update the host.
- Name new requests as [app/docs/rpc-namespacing.md](app/docs/rpc-namespacing.md) describes.

## Where code goes

| Change                              | Location                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------- |
| A product capability                | `app/packages/{app,server,desktop}/src/features/<capability>/`                  |
| A connection to an outside provider | `.../integrations/<provider>/` in the owning package                            |
| An optional extension               | `app/extensions/`, or a plugin (see [app/docs/plugins.md](app/docs/plugins.md)) |
| A wire message                      | `app/packages/protocol`                                                         |

Prefer adding a feature directory and a small call site over adding logic to a large shared file.
Read the feature's own `README.md` first, the
[coding standards](app/docs/coding-standards.md), and for interface work the
[design guide](app/docs/design.md).

Rules for every change:

- A failure a user can see carries a stable diagnostic code
  ([docs/error-codes.md](docs/error-codes.md)).
- The interface never reports something as ready when it will not run.
- Documentation and the interface do not claim a security control that the code does not enforce.
- No credentials, personal data or private machine paths in code, tests or fixtures.

## Licences, notices and copied code

Keep every copyright and licence notice that is already in a file.

Parts of `app/` come from another project under the Apache License 2.0, which requires changed
files to say so. `app/MODIFICATIONS.md` lists the changed files and `app/UNMODIFIED-FILES.sha256`
lists the ones that are still unchanged. After editing, run at the repository root:

```sh
node scripts/check-change-notices.mjs --write
```

It adds the notice where a file can carry a comment and updates both lists. A move or rename cannot
be detected from content: update the lists by hand for those. Commit the result with your change.

If you copy or adapt code or assets from elsewhere:

- Use only permissive licences, such as MIT, BSD, ISC or Apache-2.0, that let Amble ship the code
  alongside work under PolyForm Shield. GPL, LGPL, AGPL, SSPL, source-available and non-commercial
  terms are not accepted.
- Keep the original header, add the licence text beside the code or under `legal/licenses/`, and
  record the source and revision in `legal/third-party-notices.txt`. Say in the pull request what
  you copied.
- The copies of the notices bundled in the application are generated by maintainers. Do not edit
  them by hand.

A new or updated dependency must pass `node scripts/check-licences.mjs`. A reviewed exception is a
separate, explained change to `scripts/lib/licence-check.mjs`.

## Pull requests

- One focused change, with the problem it solves and a linked issue where there is one.
- Tests for the behaviour you changed. A bug fix has a test that fails without the fix.
- The commands you ran and their results. For interface changes, screenshots or a recording from
  each affected platform, and the platforms you could not test.
- For security-relevant changes, a test that shows the refused case is refused.
- Updated documentation where behaviour changed.

Maintainers may ask for changes, reshape a contribution or decline it.

## Licence of contributions

Amble is source available under [PolyForm Shield 1.0.0](LICENSE), with the exceptions listed in
[NOTICE](NOTICE). The terms below are a **draft that has not had legal review**.

By intentionally submitting a contribution for inclusion, you agree that:

1. You keep the copyright in your contribution.
2. You grant Lyre LLC, a Texas limited liability company ("Lyre"), a perpetual, worldwide, non-exclusive,
   royalty-free, irrevocable licence to use, copy, change, make new works from, sublicense and
   distribute your contribution, so that it can be distributed under PolyForm Shield 1.0.0.
3. You grant Lyre, and everyone who receives your contribution, a licence to any patent
   claims you can license that your contribution would otherwise infringe.
4. A contribution to `app/packages/plugin`, `app/packages/protocol`, `app/packages/client`,
   `app/packages/relay` or `app/plugin-examples` is provided under the Apache License 2.0, the licence of those folders.
5. You wrote the contribution, or have the right to submit it on these terms, including any
   permission your employer must give. It is provided as is, without warranty.

Say clearly in the pull request if part of it comes from somewhere else.

### Sign-off (proposed, not yet final)

The maintainers propose to require the
[Developer Certificate of Origin 1.1](https://developercertificate.org/). Please sign off each
commit with `git commit -s`, which adds this line:

```
Signed-off-by: Your Name <you@example.com>
```

The line certifies that you may submit the change under the project's licence. This term is a
proposal: it may change, and it is not enforced by CI.
