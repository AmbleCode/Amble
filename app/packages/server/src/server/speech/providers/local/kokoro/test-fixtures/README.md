The two `tokens.txt` files are the token vocabularies of the Kokoro models Amble downloads
(`kokoro-en-v0_19` and `kokoro-multi-lang-v1_0`, Apache-2.0, from the sherpa-onnx `tts-models`
release). Their SHA-256 values match `../assets/model-source.json` and `../assets/model-source.v1_0.json`;
`reply-text.test.ts` checks that, so the tests speak against the real vocabularies.
