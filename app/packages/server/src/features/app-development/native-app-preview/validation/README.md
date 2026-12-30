# Native preview validation

A re-runnable check that Amble's native app preview works against real public projects, not only
fixtures. It drives the daemon's own control API, so a pass means what a person using the app
would get.

```sh
cd app/packages/server
node --import tsx scripts/native-preview-validation/run.ts \
  --root <throwaway root outside any repository> \
  --out <evidence directory> \
  [--platform android|ios] [--projects id,id] [--wait-minutes 40] [--keep-clones]
```

`projects.json` lists each project with a pinned commit, SPDX licence and the reason it is
there. Projects that need secrets, accounts, signing identities or a paid service are not
listed, and projects whose licence does not grant cloning and building for testing are listed
under `skipped` with the reason.

## What each run does

1. Starts an isolated daemon with its own home (kept under the throwaway root so the managed
   Android tools survive between runs) and a desktop-managed owner socket.
2. For every project: clones the pinned commit into `<root>/clones/<id>` with hooks, submodules
   and LFS disabled, then checks the checked-out commit against the pin.
3. Installs JavaScript dependencies only where the project needs them, with lifecycle scripts
   disabled.
4. Opens the project as a workspace and drives `native.preview.control`: `inspect`, then the
   chosen target, variant or scheme, then `start`, then `status` until the app is launched or
   failed. Build, boot, install and launch timings come from the preview's own build timeline;
   a failure carries the preview's diagnostic code, its compiler diagnostics and the daemon's
   log line, never a paraphrase.
5. Opens the local-owner native channel and captures a frame, then checks it is not blank.
6. Stops the preview and records the stage matrix.

Stages: `clone`, `install-deps`, `detect`, `select`, `build`, `boot`, `install`, `launch`,
`first-frame`, `continuous-video`, `remote-render`. Each is `pass`, `fail`, `refused` (Amble
declined with a reason it worded for the person), `not-reached` (an earlier stage did not pass,
and the cell names it) or `not-applicable`.

Output: `matrix.json` and `matrix.md` in the evidence directory, plus the captured first frames.

## Confinement

- The harness process and every child it starts receive only the preview's own tool allowlist
  (`nativeToolEnvironment`); Amble (including older-name), cloud and token variables are removed before the
  daemon starts, and the run fails if any would still reach a child.
- Downloaded trees are never a working directory for the harness itself. Package installs use
  `--prefix`/`--dir` from a scratch directory; yarn, which has no directory flag, is the one
  exception and runs with scripts disabled.
- Builds run only through the preview's own build confinement. Nothing is signed.
- Gradle and CocoaPods caches live in the owner's home, which the preview's allowlist exposes to
  builds by design. The harness does not widen that.

## Release check

`projects.json` marks a small, pinned set with `releaseCheck: true`, one or two per kind of
project, and records the outcome each is expected to give on each platform. Run it with:

```
node --import tsx scripts/native-preview-validation/run.ts \
  --root <throwaway root> --out <evidence directory> --check
```

`--check` runs only the marked projects (or the ids named by `--projects`), writes
`release-check.md` and `release-check.json` beside the matrix, and exits 1 when any result is worse
than expected. A result is `as-expected`, `improved` (it went further or turned a failure into a
refusal or a pass; update the expectation on purpose), `regressed` (the run fails) or
`no-expectation` (not yet observed, never a pass). Ranking is passes over refused over fails; at
the same rank, stopping later is better. Nothing is waived and no result is relabelled to fit.

| Kind                | Project                                                 | Pinned commit  | Licence      | Platforms    | Expected today                                                                      |
| ------------------- | ------------------------------------------------------- | -------------- | ------------ | ------------ | ----------------------------------------------------------------------------------- |
| Android native      | android/architecture-samples                            | `ee66e1526b84` | Apache-2.0   | android      | refused at detect: compileSdk 35 not installed until the person accepts the licence |
| Android monorepo    | android/compose-samples (JetNews)                       | `78dcce9a6eec` | Apache-2.0   | android      | refused at detect: same reason                                                      |
| Android conventions | android/nowinandroid                                    | `2982e63cb691` | Apache-2.0   | android      | refused at detect: convention plugins are not read                                  |
| React Native / Expo | expo/examples (stickersmash)                            | `32b35603121a` | MIT          | android, ios | fails at install-deps: upstream peer-dependency conflict                            |
| Flutter             | flutter/gallery                                         | `d12640d4b08e` | BSD-3-Clause | android, ios | refused at detect: no Flutter SDK is provided                                       |
| iOS SwiftUI         | nalexn/clean-architecture-swiftui                       | `9eca97b8cfff` | MIT          | ios          | none recorded yet                                                                   |
| iOS with packages   | pointfreeco/swift-composable-architecture (CaseStudies) | `bf66bd83f316` | MIT          | ios          | none recorded yet                                                                   |
| iOS workspace       | SDWebImage/SDWebImage                                   | `c3ad5e1a9bf5` | MIT          | ios          | refused at detect: several Xcode projects in one folder                             |

The two iOS rows without an expectation reach the simulator (boot passes) but have not had a
stable run on the Mac: the Mac ran out of disk during the runs. They report `no-expectation`
until a clean run records what they do, and they must be given an expectation before a release
relies on this check. The React Native / Expo row has no passing project yet; the Expo example
fails to install and the React Native Paper example is not in the set until its build failure is
read.

After an owner accepts the Android SDK licence for platform 35 in Amble's setup, the two Android
rows are expected to move past detect; that result is `improved` and the expectation then changes.
