import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createEspeakFrontend,
  espeakIpaToKokoro,
  runEspeak,
  type EspeakRunner,
} from "./espeak-frontend.js";
import { espeakVoiceForSpeaker } from "./speaker-languages.js";

const files = { executable: "espeak-ng", dataDir: "." };

describe("espeak IPA to Kokoro symbols", () => {
  it("joins affricates and diphthongs the way the reference phonemizer does", () => {
    expect(espeakIpaToKokoro("t\u200dʃˈia")).toBe("ʧˈia");
    expect(espeakIpaToKokoro("d\u0361ʒˈɔka")).toBe("ʤˈɔka");
    expect(espeakIpaToKokoro("t\u200ds")).toBe("ʦ");
    expect(espeakIpaToKokoro("ˈoː\r\n")).toBe("ˈoː");
  });

  it("drops stray joiners and hyphens", () => {
    expect(espeakIpaToKokoro("a\u200db-c")).toBe("abc");
  });
});

describe("espeak frontend", () => {
  it("phonemizes each clause and puts punctuation back as pause marks", async () => {
    const seen: string[] = [];
    const run: EspeakRunner = async ({ text, voice }) => {
      seen.push(`${voice}:${text}`);
      return text === "Hola" ? "ˈola\r\n" : "kˈomo estˈa\r\n";
    };
    const frontend = createEspeakFrontend({ files, voice: "es", run });
    expect((await frontend("Hola, ¿cómo estás?")).join("")).toBe("ˈola, kˈomo estˈa?");
    expect(seen).toEqual(["es:Hola", "es:cómo estás"]);
  });

  it("maps the Hindi danda and French guillemets to marks the model has", async () => {
    const run: EspeakRunner = async () => "x";
    expect((await createEspeakFrontend({ files, voice: "hi", run })("नमस्ते।")).join("")).toBe(
      "x.",
    );
    expect(
      (await createEspeakFrontend({ files, voice: "fr-fr", run })("«Salut»")).join(""),
    ).toBe("“x”");
  });

  it("refuses text that is too long before starting anything", async () => {
    const run: EspeakRunner = async () => {
      throw new Error("should not run");
    };
    const frontend = createEspeakFrontend({ files, voice: "it", run });
    await expect(frontend("a".repeat(8_001))).rejects.toThrow("ESPEAK_TEXT_TOO_LONG");
    await expect(frontend("a, ".repeat(200))).rejects.toThrow("ESPEAK_TEXT_TOO_LONG");
  });

  it("passes a failed run through instead of speaking nothing", async () => {
    const run: EspeakRunner = async () => {
      throw new Error("ESPEAK_FAILED");
    };
    await expect(createEspeakFrontend({ files, voice: "es", run })("Hola")).rejects.toThrow(
      "ESPEAK_FAILED",
    );
  });
});

describe("speaker languages", () => {
  it("routes only the supported v1.0 speakers", () => {
    expect(espeakVoiceForSpeaker("kokoro-multi-lang-v1_0", 28)).toBe("es");
    expect(espeakVoiceForSpeaker("kokoro-multi-lang-v1_0", 53)).toBe("es");
    expect(espeakVoiceForSpeaker("kokoro-multi-lang-v1_0", 30)).toBe("fr-fr");
    expect(espeakVoiceForSpeaker("kokoro-multi-lang-v1_0", 33)).toBe("hi");
    expect(espeakVoiceForSpeaker("kokoro-multi-lang-v1_0", 36)).toBe("it");
    expect(espeakVoiceForSpeaker("kokoro-multi-lang-v1_0", 44)).toBe("pt-br");
    // English, Japanese and Chinese have no eSpeak route.
    for (const id of [0, 3, 27, 37, 41, 45, 52])
      expect(espeakVoiceForSpeaker("kokoro-multi-lang-v1_0", id)).toBeUndefined();
    expect(espeakVoiceForSpeaker("kokoro-en-v0_19", 28)).toBeUndefined();
  });
});

// Runs the real program only when a directory containing it is named, for example an extracted
// eSpeak NG release: ESPEAK_NG_TEST_DIR="C:/path/eSpeak NG".
const realDir = process.env.ESPEAK_NG_TEST_DIR;
describe.skipIf(!realDir)("real espeak-ng", () => {
  const real = {
    executable: path.join(
      realDir ?? "",
      process.platform === "win32" ? "espeak-ng.exe" : "espeak-ng",
    ),
    dataDir: realDir ?? "",
  };

  it("keeps the last letters of the final word", async () => {
    const out = await runEspeak({ files: real, voice: "es", text: "Hola" });
    expect(espeakIpaToKokoro(out)).toBe("ˈola");
  });

  it("speaks each supported language", async () => {
    for (const [voice, text] of [
      ["es", "Hola, ¿cómo estás?"],
      ["fr-fr", "Bonjour tout le monde."],
      ["hi", "नमस्ते दुनिया।"],
      ["it", "Ciao, come stai?"],
      ["pt-br", "Olá, tudo bem?"],
    ] as const) {
      const symbols = await createEspeakFrontend({ files: real, voice })(text);
      expect(symbols.length).toBeGreaterThan(3);
    }
  });
});
