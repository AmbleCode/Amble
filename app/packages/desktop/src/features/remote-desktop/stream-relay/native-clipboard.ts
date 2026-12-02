import { isValidNativeClipboardText } from "@getpaseo/protocol/whole-desktop";
export interface NativeClipboardAdapter {
  readText(): string | Promise<string>;
  writeText(text: string): void | Promise<void>;
}
/** Narrow Electron adapter; no selection clipboard, formats, HTML, files or polling. */
export function createNativeClipboardAdapter(
  clipboard: NativeClipboardAdapter,
): NativeClipboardAdapter {
  return {
    async readText() {
      const text = await clipboard.readText();
      if (!isValidNativeClipboardText(text)) throw new Error("STREAM_UNAVAILABLE");
      return text;
    },
    async writeText(text) {
      if (!isValidNativeClipboardText(text)) throw new Error("STREAM_INPUT_DENIED");
      await clipboard.writeText(text);
    },
  };
}
