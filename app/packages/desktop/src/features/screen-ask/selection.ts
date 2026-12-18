import { createRequire } from "node:module";
import path from "node:path";

/**
 * Highlighted text, read once, with no keyboard or mouse hooks.
 *
 * selection-hook's JavaScript class only reads after `start()`, and `start()` installs global
 * keyboard and mouse hooks. Its native object reads without them, so Amble loads the native
 * object directly and never calls `start()`. The clipboard fallback is switched off before
 * every read, so nothing is copied and no key is sent to another app.
 */
export interface NativeSelectionReader {
  disableClipboard(): unknown;
  getCurrentSelection(): { text?: unknown; programName?: unknown; method?: unknown } | null;
}

export interface Selection {
  text: string;
  programName: string;
  /** True when the text came from the window under the pointer, not the focused control. */
  fromPointerWindow: boolean;
}

/** selection-hook's SelectionMethod.ACCESSIBLE and CLIPBOARD. */
const METHOD_ACCESSIBLE = 3;
const METHOD_CLIPBOARD = 99;

export function loadNativeSelectionReader(): NativeSelectionReader {
  const require = createRequire(__filename);
  const root = path.dirname(require.resolve("selection-hook/package.json"));
  const load = createRequire(path.join(root, "index.js"))("node-gyp-build") as (dir: string) => {
    TextSelectionHook: new () => NativeSelectionReader;
  };
  const native = load(root);
  return new native.TextSelectionHook();
}

export function readSelection(reader: NativeSelectionReader): Selection | null {
  reader.disableClipboard();
  const data = reader.getCurrentSelection();
  if (!data || typeof data.text !== "string" || !data.text.trim()) return null;
  if (data.method === METHOD_CLIPBOARD) return null;
  return {
    text: data.text,
    programName: typeof data.programName === "string" ? data.programName : "",
    fromPointerWindow: data.method === METHOD_ACCESSIBLE,
  };
}
