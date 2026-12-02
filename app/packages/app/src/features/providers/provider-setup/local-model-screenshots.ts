import ollamaInstall from "./assets/ollama-install.png";
import ollamaReply from "./assets/ollama-reply.png";
import llamaRelease from "./assets/llama-release.png";
import llamaChat from "./assets/llama-chat.png";
import ambleSettings from "./assets/amble-settings.png";
import ambleDiscover from "./assets/amble-discover.png";
import ambleUse from "./assets/amble-use.png";
import ambleManual from "./assets/amble-manual.png";
import ambleResult from "./assets/amble-result.png";

// Metro supplies asset IDs; the browser test bundler supplies URLs.
const source = (asset: number | string) => (typeof asset === "string" ? { uri: asset } : asset);
export const localModelScreenshots = {
  "ollama-install": {
    source: source(ollamaInstall),
    aspectRatio: 1600 / 900,
    alt: "Ollama's macOS disk image, with Ollama selected beside Applications.",
  },
  "ollama-reply": {
    source: source(ollamaReply),
    aspectRatio: 1600 / 900,
    alt: "Recorded terminal session: downloading qwen3:4b-instruct succeeds, then a local prompt receives Hello!",
  },
  "llama-release": {
    source: source(llamaRelease),
    aspectRatio: 1600 / 900,
    alt: "The official llama.cpp release page lists downloads for macOS and other platforms.",
  },
  "llama-chat": {
    source: source(llamaChat),
    aspectRatio: 1600 / 900,
    alt: "llama.cpp browser chat returns three ideas for organizing a reading list.",
  },
  "amble-settings": {
    source: source(ambleSettings),
    aspectRatio: 1600 / 1066,
    alt: "Full Amble window: Providers settings with the Local models button below the provider list.",
  },
  "amble-discover": {
    source: source(ambleDiscover),
    aspectRatio: 1600 / 1066,
    alt: "Full Amble window: Add Local Model discovers Qwen 3 4b Instruct, with an Add button beneath it.",
  },
  "amble-use": {
    source: source(ambleUse),
    aspectRatio: 1600 / 1066,
    alt: "Full Amble window: Ready to use confirmation with Use Model and Done buttons.",
  },
  "amble-manual": {
    source: source(ambleManual),
    aspectRatio: 1600 / 1066,
    alt: "Full Amble window: manual address http://127.0.0.1:8085 is Connected and Local Demo can be added.",
  },
  "amble-result": {
    source: source(ambleResult),
    aspectRatio: 1600 / 1066,
    alt: "Full Amble window: a local model reads the demo README and answers Want to read, Reading, Finished.",
  },
} as const;
export type LocalModelScreenshotId = keyof typeof localModelScreenshots;
