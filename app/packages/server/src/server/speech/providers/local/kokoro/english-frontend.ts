import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

interface Language {
  loadDictionary(path: string): Promise<void>;
  generate(text: string): { phonemes: string[]; silences: unknown[] };
}

export async function createEnglishFrontend(): Promise<(text: string) => readonly string[]> {
  const modules = [
    ["language-en-us.mjs", "18b2f18c874ad19ccf8bf27e29c61b4f7ae57ca0e56ebfcf50f7b1b286b4e928"],
    ["language.mjs", "c65e360f94af979df0e2d9582419e5f4bb23231418daa38024e69f95963fdedf"],
    ["utils.mjs", "9f7cfc7df64314bd2f0e62538468fd02fd6d642dbeb224cc7bd5ce05e74e3207"],
  ];
  for (const [name, sha256] of modules) {
    const bytes = await readFile(new URL(`./vendor/modules/${name}`, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== sha256)
      throw new Error("KOKORO_FRONTEND_UNQUALIFIED");
  }
  const dictionary = new URL("./vendor/dictionaries/en-us.txt", import.meta.url);
  const bytes = await readFile(dictionary);
  if (
    createHash("sha256").update(bytes).digest("hex") !==
    "5edf7f0e8e8c49fdf5fa1d27481980d9a83edf2c9a89de5898a1a88eb215cd2e"
  )
    throw new Error("KOKORO_DICTIONARY_UNQUALIFIED");
  // Dynamically import only the pinned local source, never a network/browser backend.
  const vendorUrl = new URL("./vendor/modules/language-en-us.mjs", import.meta.url);
  const module = (await import(vendorUrl.href)) as {
    Language: new (settings: { trace: boolean }) => Language;
  };
  const language = new module.Language({ trace: false });
  await language.loadDictionary(fileURLToPath(dictionary));
  return (text) => {
    const generated = language.generate(text);
    // Plain text has no explicit break elements. Refuse rather than discard timing.
    if (generated.silences.length !== 0) throw new Error("KOKORO_CUSTOM_SILENCE_UNSUPPORTED");
    return generated.phonemes;
  };
}
