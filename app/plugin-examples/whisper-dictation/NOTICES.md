# Optional external runtime and model provenance

The plugin implementation is Amble code, licensed under the Apache License 2.0
(see [LICENSE](LICENSE)), Copyright (c) 2026 Lyre LLC, a Texas limited liability company.

The unchanged foundation Apache-2.0 notice is retained in
[licenses/Paseo-APACHE-2.0.txt](licenses/Paseo-APACHE-2.0.txt), including its
copyright and third-party carveout. Apache-2.0 applies to the identified
upstream-derived material; the MIT notices below apply to their respective
third-party components.

The package contains no external executable or model bytes. It is not a copy of the
historical keefeere speech change. That Apache source alone did not establish
model/native redistribution rights; the fork's VITS/MMS noncommercial voices
are excluded.

The optional user-supplied CPU runtime targets **whisper.cpp v1.9.6**, immutable
source `96ec4d9823e9d0211944172da35f9f29134af990`, by the ggml authors.
The [MIT license](https://github.com/ggml-org/whisper.cpp/blob/96ec4d9823e9d0211944172da35f9f29134af990/LICENSE)
states Copyright (c) 2023-2026 The ggml authors. Its source license does not
qualify a compiled binary and its dependencies. No binary assets existed in
that release at review, and no binary digest is admitted here. Reviewed v1.9.5 to
v1.9.6 on 2026-11-23: LICENSE is byte-identical (same blob), the CLI flags the plugin
passes (`--model`, `--file`, `--language`, `--threads`, `--no-gpu`, `--no-prints`,
`--no-timestamps`, `--output-txt`, `--output-file`) are unchanged, and the model
revision and both SHA-256 values below were re-read from Hugging Face unchanged.

Models are **OpenAI Whisper**, original source/weights provenance
`86098128c0b4f24f0e2aa2994de830614b474227`. OpenAI's
[README](https://github.com/openai/whisper/blob/86098128c0b4f24f0e2aa2994de830614b474227/README.md)
explicitly licenses code and model weights under the
[MIT license](https://github.com/openai/whisper/blob/86098128c0b4f24f0e2aa2994de830614b474227/LICENSE).
The optional GGML conversions come from **ggerganov/whisper.cpp** on Hugging Face,
revision `5359861c739e955e79d9a303bcbc70fb988958b1`; its
[model card](https://huggingface.co/ggerganov/whisper.cpp/blob/5359861c739e955e79d9a303bcbc70fb988958b1/README.md)
declares MIT and identifies the conversion. These are multilingual files,
not the English-only `.en` variants.

| Downloaded file | Exact bytes | SHA-256                                                          |
| --------------- | ----------: | ---------------------------------------------------------------- |
| ggml-tiny.bin   |  77,691,713 | be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21 |
| ggml-base.bin   | 147,951,465 | 60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe |

Metadata was reviewed on 2026-10-16 without downloading model bytes. The plugin
verifies actual bytes only after an explicit user download and before inference.
Original `.pt` weight metadata is retained for provenance, not used as a CLI
artifact: tiny SHA-256 `65147644a518d12f04e32d6f3b26facc3f8dd46e5390956a9424a650c0ce22b9`;
base SHA-256 `ed3a0b6b1c0edf879ad9b11b1af5a0e6ab5db9205f891f668f8b0e6c6326e34e`.

MIT permission notice for the optional software/models:

Copyright (c) 2022 OpenAI

Copyright (c) 2023-2026 The ggml authors

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
