import { isValidNativeClipboardText } from "@getpaseo/protocol/whole-desktop";
import {
  NATIVE_CLIPBOARD_IMAGE_MAX_BYTES,
  encodeNativeClipboardBase64,
  inspectNativeClipboardPng,
} from "@getpaseo/protocol/native-clipboard-image";

/** What the host found for an automatic-sync read. Concealed items never carry their content. */
export type NativeClipboardSyncRead =
  | { kind: "text"; text: string }
  | { kind: "png"; base64: string }
  | { kind: "concealed" }
  | { kind: "empty" };

export interface NativeClipboardAdapter {
  readText(): string | Promise<string>;
  writeText(text: string): void | Promise<void>;
  readSync?(images: boolean): Promise<NativeClipboardSyncRead>;
  writePng?(png: Uint8Array): void | Promise<void>;
}

/** One entry of Electron's `clipboard.read()`: the MIME types it carries and a way to read one. */
export interface ClipboardEntryLike {
  readonly types: readonly string[];
  getType(type: string): Promise<{ size: number; arrayBuffer(): Promise<ArrayBuffer> }>;
}
/**
 * The slice of Electron's clipboard this adapter uses. Electron 44 exposes the W3C-style asynchronous
 * clipboard: `read()` lists entries with their MIME types, and `has()` also answers for raw platform
 * formats written as `electron application/osclipboard;format="<name>"`. No selection clipboard, HTML,
 * RTF, bookmarks or files are read or written here.
 */
export interface ElectronClipboardLike {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
  has(mimetype: string): Promise<boolean>;
  read(): Promise<ClipboardEntryLike[]>;
  write(items: unknown[]): Promise<void>;
}

/**
 * Formats a password manager (or any app) sets to say "do not keep this". Windows: presence of
 * `ExcludeClipboardContentFromMonitorProcessing`, or a zero value in `CanIncludeInClipboardHistory` /
 * `CanUploadToCloudClipboard`. macOS: the community `org.nspasteboard.ConcealedType` marker.
 */
const CONCEALED_IF_PRESENT = [
  "ExcludeClipboardContentFromMonitorProcessing",
  "org.nspasteboard.ConcealedType",
];
const CONCEALED_IF_ZERO = ["CanIncludeInClipboardHistory", "CanUploadToCloudClipboard"];
const rawFormat = (name: string) => `electron application/osclipboard;format="${name}"`;

/**
 * True when the platform marks the current clipboard item as hidden. Fails closed: if the check itself
 * throws, or a marker is present but cannot be read, the item is treated as concealed and is not synced.
 */
export async function isClipboardConcealed(
  clipboard: Pick<ElectronClipboardLike, "has" | "read">,
): Promise<boolean> {
  try {
    const entries = await clipboard.read();
    const types = new Set(entries.flatMap((entry) => Array.from(entry.types)));
    const present = async (name: string) =>
      types.has(name) || types.has(rawFormat(name)) || (await clipboard.has(rawFormat(name)));
    for (const name of CONCEALED_IF_PRESENT) if (await present(name)) return true;
    for (const name of CONCEALED_IF_ZERO) {
      if (!(await present(name))) continue;
      const value = await readSmallFormat(entries, name);
      // A DWORD of zero means "exclude". Anything unreadable also means skip.
      if (!value || value.length < 4) return true;
      if ((value[0]! | value[1]! | value[2]! | value[3]!) === 0) return true;
    }
    return false;
  } catch {
    return true;
  }
}

async function readSmallFormat(
  entries: readonly ClipboardEntryLike[],
  name: string,
): Promise<Uint8Array | undefined> {
  const entry = entries.find((e) => e.types.includes(rawFormat(name)) || e.types.includes(name));
  if (!entry) return undefined;
  const blob = await entry.getType(entry.types.includes(rawFormat(name)) ? rawFormat(name) : name);
  return blob.size <= 16 ? new Uint8Array(await blob.arrayBuffer()) : undefined;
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
    ...(clipboard.readSync ? { readSync: (images: boolean) => clipboard.readSync!(images) } : {}),
    ...(clipboard.writePng
      ? {
          async writePng(png: Uint8Array) {
            if (!inspectNativeClipboardPng(png)) throw new Error("STREAM_INPUT_DENIED");
            await clipboard.writePng!(png);
          },
        }
      : {}),
  };
}

/** One pass over the clipboard: the text if there is any, else the image when asked for one. */
async function readContent(
  clipboard: ElectronClipboardLike,
  images: boolean,
): Promise<{ text: string } | { png: Uint8Array } | null> {
  const text = await clipboard.readText();
  if (typeof text === "string" && text !== "") return { text };
  if (!images) return null;
  for (const entry of await clipboard.read()) {
    if (!entry.types.includes("image/png")) continue;
    const blob = await entry.getType("image/png");
    if (blob.size > NATIVE_CLIPBOARD_IMAGE_MAX_BYTES) return null;
    return { png: new Uint8Array(await blob.arrayBuffer()) };
  }
  return null;
}

function sameContent(
  a: NonNullable<Awaited<ReturnType<typeof readContent>>>,
  b: Awaited<ReturnType<typeof readContent>>,
): boolean {
  if (!b) return false;
  if ("text" in a) return "text" in b && a.text === b.text;
  return (
    "png" in b &&
    a.png.length === b.png.length &&
    a.png.every((byte, index) => byte === b.png[index])
  );
}

/**
 * The automatic-sync half of the Electron adapter. A concealed item is reported without reading it.
 * Images are read as `image/png` and checked structurally, so what leaves is always a plain PNG within
 * the byte, side and pixel ceilings.
 *
 * Electron has no clipboard snapshot: every call, including an entry's `getType`, answers for what is
 * on the clipboard at that moment. So content is only sent when the clipboard is still not concealed
 * after it was read, and a second read returns the same thing. Anything else is dropped.
 */
export function createElectronSyncClipboard(
  clipboard: ElectronClipboardLike,
  createItem: (types: Record<string, Blob>) => unknown,
): Required<Pick<NativeClipboardAdapter, "readSync" | "writePng">> {
  return {
    async readSync(images) {
      if (await isClipboardConcealed(clipboard)) return { kind: "concealed" };
      const content = await readContent(clipboard, images);
      if (!content) return { kind: "empty" };
      if (await isClipboardConcealed(clipboard)) return { kind: "concealed" };
      if (!sameContent(content, await readContent(clipboard, images))) return { kind: "empty" };
      if ("text" in content) {
        return isValidNativeClipboardText(content.text)
          ? { kind: "text", text: content.text }
          : { kind: "empty" };
      }
      return inspectNativeClipboardPng(content.png)
        ? { kind: "png", base64: encodeNativeClipboardBase64(content.png) }
        : { kind: "empty" };
    },
    async writePng(png) {
      if (!inspectNativeClipboardPng(png)) throw new Error("STREAM_INPUT_DENIED");
      await clipboard.write([
        createItem({ "image/png": new Blob([png as BlobPart], { type: "image/png" }) }),
      ]);
    },
  };
}
