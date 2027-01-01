// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";

export type SherpaOnnxModelKind = "stt-offline" | "tts";

type DefaultModelRole = "stt" | "tts";

// How sherpa-onnx loads a recognition model, with file names relative to the extracted
// directory. Only families with admitted models are listed.
export type SttEngine =
  | { family: "transducer"; encoder: string; decoder: string; joiner: string; tokens: string }
  | { family: "whisper"; encoder: string; decoder: string; tokens: string }
  | { family: "dolphin"; model: string; tokens: string }
  | { family: "nemo_ctc"; model: string; tokens: string };

// Parakeet TDT v3 transcribes these 25 European languages and detects which one is spoken.
const PARAKEET_V3_LANGUAGES = [
  "bg",
  "hr",
  "cs",
  "da",
  "nl",
  "en",
  "et",
  "fi",
  "fr",
  "de",
  "el",
  "hu",
  "it",
  "lv",
  "lt",
  "mt",
  "pl",
  "pt",
  "ro",
  "sk",
  "sl",
  "es",
  "sv",
  "ru",
  "uk",
] as const;

// The 99 languages multilingual Whisper models transcribe, detecting which one is spoken.
const WHISPER_LANGUAGES = [
  "en",
  "zh",
  "de",
  "es",
  "ru",
  "ko",
  "fr",
  "ja",
  "pt",
  "tr",
  "pl",
  "ca",
  "nl",
  "ar",
  "sv",
  "it",
  "id",
  "hi",
  "fi",
  "vi",
  "he",
  "uk",
  "el",
  "ms",
  "cs",
  "ro",
  "da",
  "hu",
  "ta",
  "no",
  "th",
  "ur",
  "hr",
  "bg",
  "lt",
  "la",
  "mi",
  "ml",
  "cy",
  "sk",
  "te",
  "fa",
  "lv",
  "bn",
  "sr",
  "az",
  "sl",
  "kn",
  "et",
  "mk",
  "br",
  "eu",
  "is",
  "hy",
  "ne",
  "mn",
  "bs",
  "kk",
  "sq",
  "sw",
  "gl",
  "mr",
  "pa",
  "si",
  "km",
  "sn",
  "yo",
  "so",
  "af",
  "oc",
  "ka",
  "be",
  "tg",
  "sd",
  "gu",
  "am",
  "yi",
  "lo",
  "uz",
  "fo",
  "ht",
  "ps",
  "tk",
  "nn",
  "mt",
  "sa",
  "lb",
  "my",
  "bo",
  "tl",
  "mg",
  "as",
  "tt",
  "haw",
  "ln",
  "ha",
  "ba",
  "jv",
  "su",
] as const;

// Dolphin's 40 Eastern languages. It also covers 22 Chinese dialects under "zh".
const DOLPHIN_LANGUAGES = [
  "zh",
  "ja",
  "th",
  "ru",
  "ko",
  "id",
  "vi",
  "yue",
  "hi",
  "ur",
  "ms",
  "uz",
  "ar",
  "fa",
  "bn",
  "ta",
  "te",
  "ug",
  "gu",
  "my",
  "tl",
  "kk",
  "or",
  "ne",
  "mn",
  "km",
  "jv",
  "lo",
  "si",
  "fil",
  "ps",
  "pa",
  "kab",
  "ba",
  "ks",
  "tg",
  "su",
  "mr",
  "ky",
  "az",
] as const;

export interface PinnedModelFile {
  name: string;
  sizeBytes: number;
  // Lowercase hex SHA-256. The downloader refuses a file that does not match.
  sha256: string;
}

interface SherpaOnnxCatalogEntryBase {
  // A model is fetched either as one archive or as separately pinned files.
  archiveUrl?: string;
  // `baseUrl` names one commit of the publisher's repository, so its files cannot be replaced.
  pinnedFiles?: { baseUrl: string; files: readonly PinnedModelFile[] };
  extractedDir: string;
  label: string;
  description: string;
  // BCP 47 language tags the model transcribes or speaks.
  languages: readonly string[];
  // Exact download size. The downloader verifies the download and reports progress against it.
  downloadSizeBytes: number;
  // Lowercase hex SHA-256 of the archive at `archiveUrl`, computed 2026-11-24 from the public
  // release asset. The downloader refuses an archive that does not match. Absent means unpinned.
  sha256?: string;
  defaultFor?: DefaultModelRole;
}

interface SherpaOnnxSttEntry extends SherpaOnnxCatalogEntryBase {
  kind: "stt-offline";
  engine: SttEngine;
}

interface SherpaOnnxTtsEntry extends SherpaOnnxCatalogEntryBase {
  kind: "tts";
  requiredFiles: string[];
}

type SherpaOnnxCatalogEntry = SherpaOnnxSttEntry | SherpaOnnxTtsEntry;

const PARAKEET_INT8_ENGINE = {
  family: "transducer",
  encoder: "encoder.int8.onnx",
  decoder: "decoder.int8.onnx",
  joiner: "joiner.int8.onnx",
  tokens: "tokens.txt",
} as const satisfies SttEngine;

function whisperEngine(size: string): SttEngine {
  return {
    family: "whisper",
    encoder: `${size}-encoder.int8.onnx`,
    decoder: `${size}-decoder.int8.onnx`,
    tokens: `${size}-tokens.txt`,
  };
}

// The sherpa-onnx maintainer's Hugging Face repositories. The GitHub release archives of these
// Parakeet models are overwritten in place when the models are exported again, which changes their
// bytes and layout under the same name, so each model is pinned to one commit, file by file.
function publisherRevision(repository: string, commit: string): string {
  return `https://huggingface.co/csukuangfj/${repository}/resolve/${commit}`;
}

// Each Piper voice is read from one commit of the publisher's repository. These are the retrained
// files: their base voices are not built on the research-only Lessac recordings.
function piperVoiceRevision(folder: string): string {
  return `https://huggingface.co/rhasspy/piper-voices/resolve/8d2c956a41f53fda9e69322732b123196795ab29/${folder}`;
}

export const SHERPA_ONNX_MODEL_CATALOG = {
  "parakeet-tdt-0.6b-v2-int8": {
    kind: "stt-offline",
    pinnedFiles: {
      baseUrl: publisherRevision(
        "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8",
        "84b478d541cdbf0c296a7ab5f1e20a6f8f998114",
      ),
      files: [
        {
          name: "encoder.int8.onnx",
          sizeBytes: 652_282_309,
          sha256: "92a10bd9c23936ea0566c29f963bc57c2a5df4261b6a8921c39abea66557ca8b",
        },
        {
          name: "decoder.int8.onnx",
          sizeBytes: 7_257_753,
          sha256: "4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41",
        },
        {
          name: "joiner.int8.onnx",
          sizeBytes: 1_739_080,
          sha256: "77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428",
        },
        {
          name: "tokens.txt",
          sizeBytes: 9_384,
          sha256: "ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d",
        },
      ],
    },
    extractedDir: "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8",
    engine: PARAKEET_INT8_ENGINE,
    label: "Parakeet v2",
    description: "Accurate English transcription that runs well on a laptop CPU.",
    languages: ["en"],
    downloadSizeBytes: 661_288_526,
    defaultFor: "stt",
  },
  "parakeet-tdt-0.6b-v3-int8": {
    kind: "stt-offline",
    pinnedFiles: {
      baseUrl: publisherRevision(
        "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8",
        "ed5d745623472f97cfc2e6c2916ee248798fc5a8",
      ),
      files: [
        {
          name: "encoder.int8.onnx",
          sizeBytes: 652_282_294,
          sha256: "1afbe69c1ffdabee94755f42e4daf1d93549131a3da11356bda84fcef0f2c479",
        },
        {
          name: "decoder.int8.onnx",
          sizeBytes: 11_845_274,
          sha256: "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5",
        },
        {
          name: "joiner.int8.onnx",
          sizeBytes: 6_355_277,
          sha256: "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98",
        },
        {
          name: "tokens.txt",
          sizeBytes: 93_939,
          sha256: "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d",
        },
      ],
    },
    extractedDir: "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8",
    engine: PARAKEET_INT8_ENGINE,
    label: "Parakeet v3",
    description: "Parakeet for 25 European languages, detecting which one you speak.",
    languages: PARAKEET_V3_LANGUAGES,
    downloadSizeBytes: 670_576_784,
  },
  "whisper-tiny-en": {
    kind: "stt-offline",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-tiny.en.tar.bz2",
    extractedDir: "sherpa-onnx-whisper-tiny.en",
    engine: whisperEngine("tiny.en"),
    label: "Whisper Tiny (English)",
    description: "Small English Whisper model. Quick to download, less accurate than Parakeet.",
    languages: ["en"],
    downloadSizeBytes: 118_071_777,
    sha256: "2bd6cf965c8bb3e068ef9fa2191387ee63a9dfa2a4e37582a8109641c20005dd",
  },
  "whisper-base": {
    kind: "stt-offline",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-base.tar.bz2",
    extractedDir: "sherpa-onnx-whisper-base",
    engine: whisperEngine("base"),
    label: "Whisper Base",
    description: "Compact Whisper model for 99 languages, detecting which one you speak.",
    languages: WHISPER_LANGUAGES,
    downloadSizeBytes: 207_557_382,
    sha256: "911b2083efd7c0dca2ac3b358b75222660dc09fb716d64fbfc417ba6c99ff3de",
  },
  "whisper-turbo": {
    kind: "stt-offline",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-turbo.tar.bz2",
    extractedDir: "sherpa-onnx-whisper-turbo",
    engine: whisperEngine("turbo"),
    label: "Whisper Turbo",
    description: "Whisper's most accurate model for 99 languages and Cantonese. Slower on a CPU.",
    languages: [...WHISPER_LANGUAGES, "yue"],
    downloadSizeBytes: 563_790_207,
    sha256: "b11acbbcd660b44a8e0df33724feb5aaa709cf65668f2823d59f656312544f22",
  },
  "dolphin-base-int8": {
    kind: "stt-offline",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-dolphin-base-ctc-multi-lang-int8-2025-04-02.tar.bz2",
    extractedDir: "sherpa-onnx-dolphin-base-ctc-multi-lang-int8-2025-04-02",
    engine: { family: "dolphin", model: "model.int8.onnx", tokens: "tokens.txt" },
    label: "Dolphin",
    description: "Small model for 40 Asian and Middle Eastern languages and Chinese dialects.",
    languages: DOLPHIN_LANGUAGES,
    downloadSizeBytes: 80_671_385,
    sha256: "6f23da2303c3c2e5fa6445c450fa2a7133cd57e3da070ae5f97ab9e0dfbb4a54",
  },
  "giga-am-v3-ru": {
    kind: "stt-offline",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16.tar.bz2",
    extractedDir: "sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16",
    engine: {
      family: "transducer",
      encoder: "encoder.int8.onnx",
      decoder: "decoder.onnx",
      joiner: "joiner.onnx",
      tokens: "tokens.txt",
    },
    label: "GigaAM v3 (Russian)",
    description: "Russian transcription with punctuation.",
    languages: ["ru"],
    downloadSizeBytes: 170_197_019,
    sha256: "f9620a0099019c6afcee26525ef9ed3297fa50dd5691c1902af0c948fc1a470b",
  },
  "parakeet-tdt-110m-en-int8": {
    kind: "stt-offline",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2",
    extractedDir: "sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8",
    engine: PARAKEET_INT8_ENGINE,
    label: "Parakeet Small",
    description: "Small, fast English model with punctuation. A quick download for any laptop.",
    languages: ["en"],
    downloadSizeBytes: 108_035_095,
    sha256: "f628312e9fdf8686374cb01a69425c41732529d540860311f16f37cbc32cfe9b",
  },
  "parakeet-tdt-ctc-0.6b-ja-int8": {
    kind: "stt-offline",
    pinnedFiles: {
      baseUrl: publisherRevision(
        "sherpa-onnx-nemo-parakeet-tdt_ctc-0.6b-ja-35000-int8",
        "bef18eb066808c90bd0f5df5be685767b0732de8",
      ),
      files: [
        {
          name: "model.int8.onnx",
          sizeBytes: 655_542_604,
          sha256: "3addd00ef5bd1742078389e540b77394e4a508bdf2f4c9ad1b4a76d93e76598e",
        },
        {
          name: "tokens.txt",
          sizeBytes: 28_557,
          sha256: "732f64c53909f2620c713f4106b487d92e6f54a6915b3cd3d1dbd32f9f4f392a",
        },
      ],
    },
    extractedDir: "sherpa-onnx-nemo-parakeet-tdt_ctc-0.6b-ja-35000-int8",
    engine: { family: "nemo_ctc", model: "model.int8.onnx", tokens: "tokens.txt" },
    label: "Parakeet (Japanese)",
    description: "Japanese transcription with punctuation.",
    languages: ["ja"],
    downloadSizeBytes: 655_571_161,
  },
  "kokoro-en-v0_19": {
    kind: "tts",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2",
    extractedDir: "kokoro-en-v0_19/amble-runtime-v1",
    requiredFiles: ["model.onnx", "voices.bin", "tokens.txt", "LICENSE", "component-manifest.json"],
    label: "Kokoro (English)",
    description: "Natural-sounding English voice for voice mode replies.",
    languages: ["en"],
    downloadSizeBytes: 319_625_534,
    sha256: "912804855a04745fa77a30be545b3f9a5d15c4d66db00b88cbcd4921df605ac7",
    defaultFor: "tts",
  },
  "kokoro-multi-lang-v1_0": {
    kind: "tts",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2",
    extractedDir: "kokoro-multi-lang-v1_0/amble-runtime-v1",
    requiredFiles: ["model.onnx", "voices.bin", "tokens.txt", "LICENSE", "component-manifest.json"],
    label: "Kokoro 1.0 (English)",
    description: "Newer Kokoro release with more voices. English read-aloud only.",
    languages: ["en"],
    downloadSizeBytes: 353_773_561,
    sha256: "60703707bc05ccd48d60e1eb723f38b07d6e474795a0b6a588d7220400e0f7a4",
  },
  "kokoro-int8-en-v0_19": {
    kind: "tts",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-en-v0_19.tar.bz2",
    extractedDir: "kokoro-int8-en-v0_19/amble-runtime-v1",
    requiredFiles: [
      "model.int8.onnx",
      "voices.bin",
      "tokens.txt",
      "LICENSE",
      "component-manifest.json",
    ],
    label: "Kokoro Compact (English)",
    description: "Smaller download of the same English voices. May sound or perform differently.",
    languages: ["en"],
    downloadSizeBytes: 103_248_205,
    sha256: "c9f0dd393615805b0bab050c340834d5e684e732aec91c0e860cd30e982c08bd",
  },
  "kokoro-int8-multi-lang-v1_0": {
    kind: "tts",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_0.tar.bz2",
    extractedDir: "kokoro-int8-multi-lang-v1_0/amble-runtime-v1",
    requiredFiles: [
      "model.int8.onnx",
      "voices.bin",
      "tokens.txt",
      "LICENSE",
      "component-manifest.json",
    ],
    label: "Kokoro 1.0 Compact (English)",
    description:
      "Smaller download of Kokoro 1.0. English read-aloud only. May sound or perform differently.",
    languages: ["en"],
    downloadSizeBytes: 142_415_998,
    sha256: "72c347230107ef8a31098ec4d468a605244beef5f1ed00db97efa13518800653",
  },
  "kokoro-int8-multi-lang-v1_1": {
    kind: "tts",
    archiveUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2",
    extractedDir: "kokoro-int8-multi-lang-v1_1/amble-runtime-v1",
    requiredFiles: [
      "model.int8.onnx",
      "voices.bin",
      "tokens.txt",
      "lexicon-zh.txt",
      "LICENSE",
      "component-manifest.json",
    ],
    label: "Kokoro (Chinese)",
    description: "100 Mandarin Chinese voices. English words inside a reply may be unclear.",
    languages: ["zh", "en"],
    downloadSizeBytes: 170_186_790,
    sha256: "6ea79a9e7384721688b715d0fd4075a057559ca98e82b17760ead993918c777c",
  },
  "piper-en_GB-alba-medium": {
    kind: "tts",
    pinnedFiles: {
      baseUrl: piperVoiceRevision("en/en_GB/alba/medium"),
      files: [
        {
          name: "en_GB-alba-medium.onnx",
          sizeBytes: 63_221_984,
          sha256: "1f9da809b6da1ef4190bb5dd6cce4f4af803274539e9cf9e0693085150bac3d7",
        },
        {
          name: "en_GB-alba-medium.onnx.json",
          sizeBytes: 6_295,
          sha256: "ed4b1f015a8aae5eb26d4bdeed7b712c660f5698a0dd954aa6df9c8be60b900b",
        },
        {
          name: "MODEL_CARD",
          sizeBytes: 501,
          sha256: "0190e1016a03c46c23f8e920f395a83fc82705ed1b49ba1ded185d7d8357dd6a",
        },
      ],
    },
    extractedDir: "piper-en_GB-alba-medium",
    requiredFiles: ["en_GB-alba-medium.onnx", "en_GB-alba-medium.onnx.json", "MODEL_CARD"],
    label: "Piper Alba (British English)",
    description:
      "One British English voice. The first download also installs the eSpeak NG pronunciation add-on (GPL-3.0).",
    languages: ["en"],
    downloadSizeBytes: 63_228_780,
  },
  "piper-de_DE-thorsten-medium": {
    kind: "tts",
    pinnedFiles: {
      baseUrl: piperVoiceRevision("de/de_DE/thorsten/medium"),
      files: [
        {
          name: "de_DE-thorsten-medium.onnx",
          sizeBytes: 63_221_984,
          sha256: "fd270eb3d1ebf91d763f8a0f949b1b1bebdfefaea18c3aaf8577dd34536e064f",
        },
        {
          name: "de_DE-thorsten-medium.onnx.json",
          sizeBytes: 6_455,
          sha256: "e5bb7410dcbbcc0be6f4544f6bc66612b315ab5cb3099ec44bb46d860bc7cca9",
        },
        {
          name: "MODEL_CARD",
          sizeBytes: 427,
          sha256: "c638118fb06eb07d59e60270097c250cf2de81a037320a8a6306fec652ad13b0",
        },
      ],
    },
    extractedDir: "piper-de_DE-thorsten-medium",
    requiredFiles: ["de_DE-thorsten-medium.onnx", "de_DE-thorsten-medium.onnx.json", "MODEL_CARD"],
    label: "Piper Thorsten (German)",
    description:
      "One German voice. The first download also installs the eSpeak NG pronunciation add-on (GPL-3.0).",
    languages: ["de"],
    downloadSizeBytes: 63_228_866,
  },
  "piper-fr_FR-siwis-medium": {
    kind: "tts",
    pinnedFiles: {
      baseUrl: piperVoiceRevision("fr/fr_FR/siwis/medium"),
      files: [
        {
          name: "fr_FR-siwis-medium.onnx",
          sizeBytes: 63_221_984,
          sha256: "b1d946fd68d0347155fa59bce0a018924abbef3c1561181db45ca463d83963ef",
        },
        {
          name: "fr_FR-siwis-medium.onnx.json",
          sizeBytes: 6_369,
          sha256: "3b3efdbcdcae930c40d8255527170ec5c87bf05e510b67f53d75fd028df40f43",
        },
        {
          name: "MODEL_CARD",
          sizeBytes: 502,
          sha256: "f75d76ec577b5e7a49a7462883d31ef65383022387818a9a0b75bdaf90b9010c",
        },
      ],
    },
    extractedDir: "piper-fr_FR-siwis-medium",
    requiredFiles: ["fr_FR-siwis-medium.onnx", "fr_FR-siwis-medium.onnx.json", "MODEL_CARD"],
    label: "Piper Siwis (French)",
    description:
      "One French voice. The first download also installs the eSpeak NG pronunciation add-on (GPL-3.0).",
    languages: ["fr"],
    downloadSizeBytes: 63_228_855,
  },
  "piper-es_ES-davefx-medium": {
    kind: "tts",
    pinnedFiles: {
      baseUrl: piperVoiceRevision("es/es_ES/davefx/medium"),
      files: [
        {
          name: "es_ES-davefx-medium.onnx",
          sizeBytes: 63_221_984,
          sha256: "d2c9224e122321aac3c33343957fff4d0f465226cb74c66b0f520ca3f8c0dd07",
        },
        {
          name: "es_ES-davefx-medium.onnx.json",
          sizeBytes: 6_175,
          sha256: "7d82d069eccca0f87963bd23c33166fe1ef6d24a6b231543931bfe692397f256",
        },
        {
          name: "MODEL_CARD",
          sizeBytes: 418,
          sha256: "2d55d0d84100cde9d9ed88866c2625c89d333a45507d88aa8bae40f6de94c134",
        },
      ],
    },
    extractedDir: "piper-es_ES-davefx-medium",
    requiredFiles: ["es_ES-davefx-medium.onnx", "es_ES-davefx-medium.onnx.json", "MODEL_CARD"],
    label: "Piper davefx (Spanish)",
    description:
      "One Spanish voice. The first download also installs the eSpeak NG pronunciation add-on (GPL-3.0).",
    languages: ["es"],
    downloadSizeBytes: 63_228_577,
  },
} as const satisfies Record<string, SherpaOnnxCatalogEntry>;

export type SherpaOnnxModelId = keyof typeof SHERPA_ONNX_MODEL_CATALOG;
export type LocalSpeechModelId = SherpaOnnxModelId;

type ModelIdByKind<K extends SherpaOnnxModelKind> = {
  [Id in SherpaOnnxModelId]: (typeof SHERPA_ONNX_MODEL_CATALOG)[Id]["kind"] extends K ? Id : never;
}[SherpaOnnxModelId];

export type LocalSttModelId = ModelIdByKind<"stt-offline">;
export type LocalTtsModelId = ModelIdByKind<"tts">;

const ALL_MODEL_IDS: SherpaOnnxModelId[] = Object.keys(SHERPA_ONNX_MODEL_CATALOG).filter(
  (k): k is SherpaOnnxModelId => k in SHERPA_ONNX_MODEL_CATALOG,
);

function isLocalSttModelId(id: SherpaOnnxModelId): id is LocalSttModelId {
  return SHERPA_ONNX_MODEL_CATALOG[id].kind !== "tts";
}

function isLocalTtsModelId(id: SherpaOnnxModelId): id is LocalTtsModelId {
  return SHERPA_ONNX_MODEL_CATALOG[id].kind === "tts";
}

export const LOCAL_STT_MODEL_IDS: LocalSttModelId[] = ALL_MODEL_IDS.filter(isLocalSttModelId);

export const LOCAL_TTS_MODEL_IDS: LocalTtsModelId[] = ALL_MODEL_IDS.filter(isLocalTtsModelId);

function resolveDefaultModelId(role: "stt"): LocalSttModelId;
function resolveDefaultModelId(role: "tts"): LocalTtsModelId;
function resolveDefaultModelId(role: DefaultModelRole): SherpaOnnxModelId {
  const match = ALL_MODEL_IDS.find((id) => {
    const entry: SherpaOnnxCatalogEntry = SHERPA_ONNX_MODEL_CATALOG[id];
    return entry.defaultFor === role;
  });
  if (!match) {
    throw new Error(`No default model configured for role '${role}'`);
  }
  return match;
}

export const DEFAULT_LOCAL_STT_MODEL = resolveDefaultModelId("stt");
export const DEFAULT_LOCAL_TTS_MODEL = resolveDefaultModelId("tts");

function createModelIdSchema<T extends string>(modelIds: readonly T[]): z.ZodType<T, string> {
  const validIds = new Set<string>(modelIds);
  return z
    .string()
    .trim()
    .toLowerCase()
    .refine((value) => validIds.has(value), {
      message: "Invalid model id",
    })
    .transform((value) => value as T);
}

export const LocalSpeechModelIdSchema = createModelIdSchema(ALL_MODEL_IDS);
export const LocalSttModelIdSchema = createModelIdSchema(LOCAL_STT_MODEL_IDS);
export const LocalTtsModelIdSchema = createModelIdSchema(LOCAL_TTS_MODEL_IDS);

/** Every file the engine needs, relative to the extracted model directory. */
export function engineFiles(engine: SttEngine): string[] {
  return Object.entries(engine).flatMap(([key, value]) => {
    if (key === "family") return [];
    return [value as string];
  });
}

export function requiredModelFiles(entry: SherpaOnnxCatalogEntry): string[] {
  return entry.kind === "stt-offline" ? engineFiles(entry.engine) : entry.requiredFiles;
}

export type SherpaOnnxModelSpec = SherpaOnnxCatalogEntry & {
  id: SherpaOnnxModelId;
  requiredFiles: string[];
};

export function listSherpaOnnxModels(): SherpaOnnxModelSpec[] {
  return ALL_MODEL_IDS.map((id) => {
    const entry: SherpaOnnxCatalogEntry = SHERPA_ONNX_MODEL_CATALOG[id];
    return Object.assign({ id }, entry, { requiredFiles: requiredModelFiles(entry) });
  });
}

export function getSherpaOnnxModelSpec(id: SherpaOnnxModelId): SherpaOnnxModelSpec {
  const spec = SHERPA_ONNX_MODEL_CATALOG[id];
  if (!spec) {
    throw new Error(`Unknown local speech model id: ${id}`);
  }
  return {
    id,
    ...spec,
    requiredFiles: requiredModelFiles(spec),
  };
}

export function getLocalSttEngine(id: LocalSttModelId): SttEngine {
  const entry = SHERPA_ONNX_MODEL_CATALOG[id];
  if (entry.kind !== "stt-offline") {
    throw new Error(`Unknown local speech-to-text model id: ${id}`);
  }
  return entry.engine;
}
