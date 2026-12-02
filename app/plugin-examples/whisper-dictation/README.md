# Whisper dictation for Amble (formerly Amble)

This optional plugin records up to 30 seconds on the client, transcribes on the
selected computer with a compatible whisper.cpp CPU CLI, and offers an editable
transcript to copy. It does not submit agent messages or change the built-in
Sherpa, VAD, Kokoro or other speech providers.

## Installation and setup

The package is an uninstalled **0.1.1** development candidate. No registry listing,
Marketplace installation, published download or installed-platform acceptance is
claimed. The real Amble plugin manager accepts this directory or a Git/npm source
containing the same package. An npm `.tgz` produced with `npm pack --ignore-scripts`
is a distributable package for a future reviewed registry publication; raw tarball
installation is not claimed by the Amble source selector.

1. Supply a trusted compatible whisper.cpp CPU CLI on the selected computer.
   The API targeted is v1.9.6, source revision
   `96ec4d9823e9d0211944172da35f9f29134af990`.
   Its [source build instructions](https://github.com/ggml-org/whisper.cpp/tree/96ec4d9823e9d0211944172da35f9f29134af990#quick-start)
   describe building `whisper-cli`. Use CPU-only build options, with SDL, FFmpeg,
   GPU and other optional integrations disabled. Runtime binaries and their
   dependencies need separate review; the extension does not download or build them.
2. Install this directory through **Settings > Plugins**, or use
   `amble-foundation plugin install /absolute/path/to/whisper-dictation`.
   Plugins are trusted, unsandboxed code. Enable plugins only with the computer
   owner's explicit consent. Installation is not performed by these instructions.
3. Open **Whisper dictation** in plugin settings or the Command Center. Save the
   CLI's absolute path on that computer, choose **Enable dictation**, select a
   model and explicitly choose **Download**. Path configuration checks an ordinary
   executable file; CLI compatibility is established only by a successful use.
4. Choose a spoken language or automatic detection. **Start dictation** requests
   microphone permission. **Stop & transcribe** sends the captured PCM to that
   computer, checks the model hash and invokes the CLI with CPU/WAV arguments.
   Thirty seconds stops and transcribes automatically. Edit and copy the result.

Requires foundation SDK `>=0.11.2 <0.12.0`, stable Amble `>=0.1.7 <0.3.0` or the
specific `0.1.8-test` or `0.2.0-test` prerelease, and the
`plugin-dictation-audio-v1` capability on both host and client. Older clients do
not receive or invoke the incompatible entry. The plugin uses React Native
controls for desktop, browser, iOS and Android clients; real microphones and
installed devices are not qualified by fake tests. CLI execution belongs to the
selected Windows/macOS/Linux computer, not the phone. No native CPU platform
artifact is bundled or certified by this package.

## Data, cancellation and storage

Audio stays in bounded client memory while recording. It is sent over the existing
authenticated plugin connection only after Stop & transcribe, in at most 32 KiB
base64 messages. The host holds at most 960,000 raw PCM bytes for one operation;
an incomplete upload expires after 60 seconds. Only the active plugin owner's
existing RPC authority is used; app-only viewers and pairing alone gain no access.
Disconnect, hidden capture surfaces and plugin disposal stop owned recording.

Models are fetched anonymously from the pinned Hugging Face revision and its
approved HTTPS CDN redirects, only following the explicit Download action.
Exact size and SHA-256 precede activation; the full model is checked again before
each transcription. The data directory contains fixed model names under
`whisper-models-v1` and a private `whisper-config-v1.json`. Settings contain the
local CLI path and enablement; status output never exposes that path.

Cancel and Disable abort active downloads or inference. CLI output is bounded,
its environment excludes inherited provider credentials, and it has a two-minute
deadline with forced termination after a grace interval. Each transcription uses
a private temporary WAV and output file, removed when its process ends. A hard
computer crash can leave an interrupted temporary directory; it is not silently
deleted on the next start. The CLI is trusted local code and can access the host;
these bounds do not sandbox it or prove its dependency licenses.

Disable stops work and retains models. **Remove downloaded model** frees only the
chosen plugin model. Amble retains the plugin's data directory when disabling or
uninstalling, so remove models before uninstalling if storage should be reclaimed.
Transcript edits survive cancel/disable while the panel stays mounted; transcript
text is not persisted and should be copied before closing the panel or changing
computers. New recognized text appends to existing edits. Audio and transcripts
are not sent to model hosting services. Ordinary local OS swap/crash behavior is
outside the extension's in-memory retention guarantee.

## Verification and limits

Focused tests use injected fetch/CLI/recorder fakes and tiny deterministic model
fixtures. They exercise the same streaming size/hash/redirect/admission and WAV
adapter code as production without downloading models or running a provider.
The maintainer's source typecheck and static plugin compiler checks do not
activate a plugin. `npm pack --ignore-scripts` assembles the optional package
without publishing it. Real model bytes, local CLI performance/accuracy,
microphone permission UX, OS process cleanup, installed desktop and physical
mobile acceptance remain separate checks.

See [NOTICES.md](NOTICES.md) for the exact model and runtime provenance. No source
from the historical speech fork, VITS/MMS noncommercial voices, Python/Torch
conversion toolchain, FFmpeg, SDL or native binaries is included.

## License context

The Amble plugin code is licensed under the Apache License 2.0; see [LICENSE](LICENSE).
Component notices are in [NOTICES.md](NOTICES.md) and [licenses/](licenses/). The
licence of the software the host is derived from is preserved unchanged as
[Paseo-APACHE-2.0.txt](licenses/Paseo-APACHE-2.0.txt). Third-party Apache-2.0 and MIT
terms govern only their respective components.
