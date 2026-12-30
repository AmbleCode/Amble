import { expect, test, vi } from "vitest";
import { encodeNativeClipboardBase64 } from "@getpaseo/protocol/native-clipboard-image";
import {
  createElectronSyncClipboard,
  createNativeClipboardAdapter,
  isClipboardConcealed,
  type ClipboardEntryLike,
  type ElectronClipboardLike,
} from "./native-clipboard.js";

/** A real 1x1 PNG. */
const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
);

type Formats = Record<string, number[] | Uint8Array | true>;

function fake(input: { text?: string; formats?: Formats; png?: Uint8Array | null } = {}) {
  const formats = input.formats ?? {};
  const blobOf = (bytes: Uint8Array) => ({
    size: bytes.length,
    arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer,
  });
  const raw = (name: string) => `electron application/osclipboard;format="${name}"`;
  const entries: ClipboardEntryLike[] = [
    {
      types: [
        ...Object.keys(formats).map(raw),
        ...(input.text ? ["text/plain"] : []),
        ...(input.png ? ["image/png"] : []),
      ],
      getType: async (type) => {
        if (type === "image/png") return blobOf(input.png!);
        const name = Object.keys(formats).find((key) => raw(key) === type);
        const value = name ? formats[name] : undefined;
        if (value === undefined) throw new Error("missing");
        return blobOf(value === true ? new Uint8Array() : Uint8Array.from(value));
      },
    },
  ];
  const write = vi.fn(async () => {});
  const clipboard: ElectronClipboardLike = {
    readText: async () => input.text ?? "",
    writeText: vi.fn(async () => {}),
    has: async (mime) => Object.keys(formats).some((key) => raw(key) === mime),
    read: async () => entries,
    write,
  };
  return { clipboard, write };
}
const item = (types: Record<string, Blob>) => ({ types });

test("password-manager marks are detected on Windows and macOS", async () => {
  expect(await isClipboardConcealed(fake().clipboard)).toBe(false);
  for (const name of [
    "ExcludeClipboardContentFromMonitorProcessing",
    "org.nspasteboard.ConcealedType",
  ])
    expect(await isClipboardConcealed(fake({ formats: { [name]: true } }).clipboard)).toBe(true);
  expect(
    await isClipboardConcealed(
      fake({ formats: { CanIncludeInClipboardHistory: [0, 0, 0, 0] } }).clipboard,
    ),
  ).toBe(true);
  expect(
    await isClipboardConcealed(
      fake({ formats: { CanIncludeInClipboardHistory: [1, 0, 0, 0] } }).clipboard,
    ),
  ).toBe(false);
  // Present but unreadable value: skip rather than guess.
  expect(
    await isClipboardConcealed(fake({ formats: { CanUploadToCloudClipboard: [] } }).clipboard),
  ).toBe(true);
});

test("a failing format check fails closed and never reads the content", async () => {
  const f = fake({ text: "secret" });
  f.clipboard.read = async () => {
    throw new Error("boom");
  };
  const readText = vi.spyOn(f.clipboard, "readText");
  const sync = createElectronSyncClipboard(f.clipboard, item);
  expect(await sync.readSync(true)).toEqual({ kind: "concealed" });
  expect(readText).not.toHaveBeenCalled();
});

test("a concealed item is reported without its text or image", async () => {
  const f = fake({
    text: "hunter2",
    formats: { "org.nspasteboard.ConcealedType": true },
    png: PNG,
  });
  const readText = vi.spyOn(f.clipboard, "readText");
  const sync = createElectronSyncClipboard(f.clipboard, item);
  expect(await sync.readSync(true)).toEqual({ kind: "concealed" });
  expect(readText).not.toHaveBeenCalled();
});

test("sync reads prefer text, then an image only when images are asked for", async () => {
  const sync = (f: ReturnType<typeof fake>) => createElectronSyncClipboard(f.clipboard, item);
  expect(await sync(fake({ text: "hello" })).readSync(true)).toEqual({
    kind: "text",
    text: "hello",
  });
  expect(await sync(fake({ png: PNG })).readSync(false)).toEqual({ kind: "empty" });
  expect(await sync(fake({ png: PNG })).readSync(true)).toEqual({
    kind: "png",
    base64: encodeNativeClipboardBase64(PNG),
  });
  expect(await sync(fake()).readSync(true)).toEqual({ kind: "empty" });
});

test("images that are not a valid PNG within the caps are not offered", async () => {
  const sync = (png: Uint8Array) =>
    createElectronSyncClipboard(fake({ png }).clipboard, item).readSync(true);
  expect(await sync(new Uint8Array([1, 2, 3]))).toEqual({ kind: "empty" });
  expect(await sync(new Uint8Array(9 * 1024 * 1024))).toEqual({ kind: "empty" });
});

test("oversized text is not offered", async () => {
  const f = fake({ text: "x".repeat(70_000) });
  expect(await createElectronSyncClipboard(f.clipboard, item).readSync(true)).toEqual({
    kind: "empty",
  });
});

test("writing a PNG validates it, then hands Electron one image/png item", async () => {
  const f = fake();
  const sync = createElectronSyncClipboard(f.clipboard, item);
  await sync.writePng(PNG);
  expect(f.write).toHaveBeenCalledOnce();
  const written = (f.write.mock.calls[0] as unknown as [{ types: Record<string, Blob> }[]])[0];
  expect(Object.keys(written[0]!.types)).toEqual(["image/png"]);
  await expect(sync.writePng(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow("STREAM_INPUT_DENIED");
  expect(f.write).toHaveBeenCalledOnce();
});

test("the wrapper keeps the plain text path and re-checks PNGs", async () => {
  const inner = {
    readText: () => "ok",
    writeText: vi.fn(),
    readSync: vi.fn(async () => ({ kind: "empty" as const })),
    writePng: vi.fn(),
  };
  const wrapped = createNativeClipboardAdapter(inner);
  expect(await wrapped.readText()).toBe("ok");
  await expect(wrapped.writePng!(new Uint8Array([1]))).rejects.toThrow();
  expect(inner.writePng).not.toHaveBeenCalled();
  expect(
    createNativeClipboardAdapter({ readText: () => "", writeText: () => {} }).readSync,
  ).toBeUndefined();
});

/**
 * A clipboard whose content another app can replace between two calls, as Electron's lazily read
 * items allow: every call answers for whatever is on the clipboard at that moment.
 */
function changing(first: { text?: string; png?: Uint8Array; formats?: Formats }) {
  let now = fake(first).clipboard;
  const clipboard: ElectronClipboardLike = {
    readText: () => now.readText(),
    writeText: async () => {},
    has: (mime) => now.has(mime),
    read: async () =>
      (await now.read()).map((entry, index) => ({
        types: entry.types,
        getType: async (type: string) => (await now.read())[index]!.getType(type),
      })),
    write: async () => {},
  };
  return {
    clipboard,
    replace(next: { text?: string; png?: Uint8Array; formats?: Formats }) {
      now = fake(next).clipboard;
    },
  };
}
const HIDDEN: Formats = { ExcludeClipboardContentFromMonitorProcessing: true };

test("a password copied right after the hidden-item check is not synced", async () => {
  const c = changing({ text: "hello" });
  const readText = c.clipboard.readText;
  c.clipboard.readText = async () => {
    c.replace({ text: "hunter2", formats: HIDDEN });
    return readText();
  };
  expect(await createElectronSyncClipboard(c.clipboard, item).readSync(true)).toEqual({
    kind: "concealed",
  });
});

test("a password replaced again before the re-check is not synced", async () => {
  const c = changing({ text: "hello" });
  const readText = c.clipboard.readText;
  let reads = 0;
  c.clipboard.readText = async () => {
    if (reads++ > 0) return readText();
    c.replace({ text: "hunter2", formats: HIDDEN });
    const secret = await readText();
    c.replace({ text: "something else" });
    return secret;
  };
  expect(await createElectronSyncClipboard(c.clipboard, item).readSync(true)).toEqual({
    kind: "empty",
  });
});

test("a hidden image copied right after the check is not synced", async () => {
  const c = changing({ png: PNG });
  const readText = c.clipboard.readText;
  c.clipboard.readText = async () => {
    const text = await readText();
    c.replace({ png: PNG, formats: HIDDEN });
    return text;
  };
  expect(await createElectronSyncClipboard(c.clipboard, item).readSync(true)).toEqual({
    kind: "concealed",
  });
});
