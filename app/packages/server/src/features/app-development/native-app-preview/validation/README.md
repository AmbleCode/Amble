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
  (`nativeToolEnvironment`); Amble, Lyre, Paseo, cloud and token variables are removed before the
  daemon starts, and the run fails if any would still reach a child.
- Downloaded trees are never a working directory for the harness itself. Package installs use
  `--prefix`/`--dir` from a scratch directory; yarn, which has no directory flag, is the one
  exception and runs with scripts disabled.
- Builds run only through the preview's own build confinement. Nothing is signed.
- Gradle and CocoaPods caches live in the owner's home, which the preview's allowlist exposes to
  builds by design. The harness does not widen that.
