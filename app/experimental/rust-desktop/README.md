# Amble Experimental desktop

Linux x64 development experiment for the Amble React Native app in a Rust GPUI window with V8. Electron remains the shipping desktop. This directory is outside the npm workspaces. There is no packaging or release step.

Run the small source checks from the repository root with Node 24.

```sh
node --test app/experimental/rust-desktop/check.test.mjs
```

The Linux PR job prepares a temporary copy of the app, builds its dependencies, then runs check-linux.sh there. **Use only a disposable copy.** The script overlays platform sources and replaces the Markdown React Native configuration inside that copy. It needs the Linux libraries listed in CI, Rust stable, CMake, Ninja and several GB of disk. It checks the real route bundle, runs native tests and builds a debug executable. A build alone cannot verify window startup or interactions.

Use only synthetic data in an isolated environment. This target has no approved persistent profile, secure storage, file grants, daemon management, embedded browser, microphone or desktop capture. Settings and the replica are in memory and disappear at exit. Do not sign in, pair a real computer or use production workspaces. The trusted JavaScript bundle runs in the native process. No renderer sandbox or extension execution boundary has been established here.

See [notices](NOTICE.md) for source and licence details.
