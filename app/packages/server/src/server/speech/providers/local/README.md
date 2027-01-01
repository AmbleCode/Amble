# Local speech

The existing worker/client owns serialization and lifecycle. Recognition and VAD
use the narrow Sherpa bridge at `sherpa/native-runtime/index.cjs`; synthesis uses
the public `kokoro/index.ts` entry with official ONNX Runtime and a pinned MIT
English frontend (see its `vendor/LICENSE`). The retired Sherpa OfflineTts path is not an alternative
provider. OpenAI/provider selection retains its existing owner.

`sherpa/native-runtime/source.json` records exact native files and separate official
ONNX Node files per target. A pending target, changed hash, linked path, extra member
or stale compiled descriptor denies use/packaging. Stock npm Sherpa native packages
are excluded from Electron delivery. Do not add a stock-package fallback.

Prepare an admitted target from an exact reviewed, ordinary source directory:

```sh
node packages/server/scripts/prepare-speech-runtime.mjs --target win32-x64 --source /path/to/reviewed/four-files
```

For a clean checkout, acquire the pinned public archives instead:

```sh
node packages/server/scripts/prepare-speech-runtime.mjs --target win32-x64 --download
```

This checks the full no-TTS archive SHA-256 and npm addon archive SHA-512,
then streams only approved regular members to ordinary output files. It never
installs the stock wrapper or copies its GPL-bearing companions. Each selected
member and the complete payload must match the descriptor. A valid existing
target is reused; changed existing files and pending targets deny before download.
Transient request failures have at most three attempts with one-second backoff
inside one 120-second deadline. Cancellation, failed body transfers and integrity
failures are terminal; failed transfers remove only their newly created file.
The five desktop producer workflows use this same preparation path. Mac builds
remain blocked until genuinely macOS 13-compatible binaries are qualified.

Run from `app`. Preparation validates before staging and refuses an existing target
directory when using `--source`; owned failed staging directories are removed.
The normal server asset copier supplies both compiled layouts, and
beforePack verifies those layouts plus the separate official ONNX binding.
afterPack/final payload auditing rejects unreviewed Sherpa/eSpeak files, including
lib-prefixed Linux/Mac libraries. Qualifying native inputs does not qualify an
installed application or store release.

Nix tracing retains only host speech assets, Kokoro vendor/data and the separate
official ONNX Node closure. Nix fixed-output sourcing, its Node 22/platform matrix
and ELF fixups remain unqualified. Post-fixup checks deny changed native bytes;
there is no stock-package fallback.

Kokoro uses the clean `amble-runtime-v1` model namespace. Only its four canonical
members and bound component manifest are accepted. Existing model/cache directories
remain preserved; never copy `espeak-ng-data` into the clean namespace. Model/front
end licenses, complete native notices and exact covered-source access travel through
the existing legal generator.

See [the current replacement record](../../../../../../../../docs/implementation/speech-non-gpl-completion-20261004.md)
for per-platform native results, historical failures and remaining package/Mac gates.
The [November 4 upstream update](../../../../../../../../docs/implementation/speech-upstream-update-20261019.md)
records the new pins, owner-trusted Windows/Linux inventory admission and pending
native requalification. Both new Mac targets remain denied; earlier signed
derivative and native receipts apply only to their original bytes.

## Kokoro downloads and the Chinese voices

The release archives of the Kokoro 1.0 and 1.1 models are overwritten in place, so their members are
fetched one by one from a pinned commit of the maintainer's Hugging Face repositories
(`KOKORO_PINNED_FILE_BASES`). The member hashes in `kokoro/assets/` are unchanged by this, so
installed copies stay valid.

`kokoro-int8-multi-lang-v1_1` is Kokoro v1.1-zh. `kokoro/chinese-frontend.ts` speaks it from the
release's `lexicon-zh.txt`, with no eSpeak, jieba or rule files. Only its 100 Chinese speakers are
offered: speakers 0-2 are English voices trained on synthetic recordings of unclear origin.

## Recognition model downloads

`sherpa/model-catalog.ts` pins every download by size and SHA-256. The sherpa-onnx GitHub release
overwrites an asset under the same name when a model is exported again, so a matching URL does not
mean matching bytes. Parakeet v2, v3 and Japanese are therefore fetched file by file from one commit
of the maintainer's Hugging Face repositories.

Do not repin a model to silence `SPEECH_MODEL_CHECKSUM_MISMATCH`. Establish what the publisher
changed first. A newer export can also change the layout: the December 2026 Parakeet archives keep
encoder weights in a separate `.weights` file, which this runtime has not been qualified against.

Installed files that fail verification are replaced only when the user asks
(`replaceRetained`). The previous folder is renamed to `<model>.kept-<time>`, never deleted.

## Pronunciation add-on (ADR-0177)

Kokoro 1.0 Spanish, French, Hindi, Italian and Portuguese speakers use an optional, separate,
unmodified `espeak-ng` program found at `<models>/pronunciation/espeak-ng/`. `pronunciation-addon.ts`
runs it only if every file matches `manifest.json`; otherwise the voice keeps the English frontend.
`espeak-frontend.ts` starts it with fixed arguments and bounded time and output, never in process, and
rewrites its IPA to Kokoro symbols as hexgrad/misaki (Apache-2.0) does. eSpeak is GPL-3.0-or-later: it is
never linked, bundled or added to core code, and the add-on is built and released from its own
repository (`AmbleCode/amble-espeak-ng-addon`), not this one. Japanese and Chinese have no route. To test the real program,
set `ESPEAK_NG_TEST_DIR` to a directory that contains `espeak-ng` and `espeak-ng-data`.

## Piper voices

`piper/` speaks four voices, one model each (Alba, Thorsten, Siwis, davefx), with ONNX Runtime and the
eSpeak NG add-on. They are the retrained files in `rhasspy/piper-voices`, pinned to one commit. Do not
swap in the older files of the same names: those are fine-tuned from research-only recordings.
Downloading a voice installs the add-on first, and the voices are listed only where
`PRONUNCIATION_ADDON_RELEASES` has an entry for the computer.
