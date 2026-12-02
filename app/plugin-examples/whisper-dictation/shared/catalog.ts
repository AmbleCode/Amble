/** Model metadata reviewed independently on 2026-10-16. No model bytes ship here. */
export const MODEL_REVISION = "5359861c739e955e79d9a303bcbc70fb988958b1";
export const MODELS = {
  tiny: {
    label: "Tiny multilingual",
    bytes: 77_691_713,
    sha256: "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21",
  },
  base: {
    label: "Base multilingual",
    bytes: 147_951_465,
    sha256: "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe",
  },
} as const;
export type ModelId = keyof typeof MODELS;
export const modelUrl = (id: ModelId) =>
  `https://huggingface.co/ggerganov/whisper.cpp/resolve/${MODEL_REVISION}/ggml-${id}.bin`;
export const MAX_PCM_BYTES = 16_000 * 2 * 30;
export const MAX_PCM_BASE64 = (MAX_PCM_BYTES / 3) * 4;
export const LANGUAGES = [
  { value: "auto", label: "Detect language" },
  { value: "en", label: "English" },
  { value: "uk", label: "Українська" },
  { value: "es", label: "Español" },
  { value: "fr", label: "Français" },
  { value: "de", label: "Deutsch" },
  { value: "ja", label: "日本語" },
  { value: "zh", label: "中文" },
] as const;
export type Language = (typeof LANGUAGES)[number]["value"];
