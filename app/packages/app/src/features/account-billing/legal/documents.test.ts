import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { expect, it, vi } from "vitest";
import { isLocalLegalAssetUri, type LegalDocument, legalDocuments } from "./documents";
import { loadLegalDocument } from "./load-document";
import { loadLegalDocumentText } from "./load-text";

// The generated legal text is imported on demand, and Vite charges that first transform to the
// test that asks for it. Pay it during collection so a cold worker does not spend a test's timeout
// on module loading; the deferral test below resets modules to prove the laziness itself.
await loadLegalDocumentText(legalDocuments[0]!.file);

it("delivers exact copies of every explicit legal asset for offline reading", async () => {
  for (const document of legalDocuments) {
    const original = readFileSync(
      new URL(`../../../../assets/legal/${document.file}`, import.meta.url),
      "utf8",
    );
    expect(await loadLegalDocumentText(document.file)).toBe(original);
    expect(await loadLegalDocument(document)).toBe(original);
  }
});

it("fails closed for a document that is not in the generated text module", async () => {
  const missing = { file: "missing.txt", title: "Missing" } as unknown as LegalDocument;
  await expect(loadLegalDocumentText(missing.file)).rejects.toThrow("LEGAL_ASSET_UNAVAILABLE");
});

it("recognizes only local asset schemes", () => {
  expect(isLocalLegalAssetUri("file:///assets/legal/notices.txt")).toBe(true);
  expect(isLocalLegalAssetUri("asset:///notices.txt")).toBe(true);
  expect(isLocalLegalAssetUri("content://notices.txt")).toBe(true);
  expect(isLocalLegalAssetUri("http://localhost:8081/notices.txt")).toBe(false);
  expect(isLocalLegalAssetUri("unknown:notices")).toBe(false);
});

it("defers generated notice evaluation until a document is requested", async () => {
  vi.resetModules();
  const evaluate = vi.fn(() => ({
    legalDocumentTexts: { "PASEO-LICENSE.txt": "Complete retained license" },
  }));
  vi.doMock("./legal-text.generated", evaluate);
  try {
    const metadata = await import("./documents");
    const loader = await import("./load-document");
    expect(metadata.legalDocuments.length).toBe(legalDocuments.length);
    expect(evaluate).not.toHaveBeenCalled();
    const document = metadata.legalDocuments.find(({ file }) => file === "PASEO-LICENSE.txt");
    if (!document) throw new Error("Retained Paseo license is missing");
    expect(await loader.loadLegalDocument(document)).toBe("Complete retained license");
    expect(await loader.loadLegalDocument(document)).toBe("Complete retained license");
    expect(evaluate).toHaveBeenCalledTimes(1);
  } finally {
    vi.doUnmock("./legal-text.generated");
    vi.resetModules();
  }
});

interface NativeAsset {
  uri: string;
  localUri: string | null;
  downloadAsync(): Promise<void>;
}

// Execute the actual native loader with Metro's literal .txt modules represented
// by registry IDs. Node cannot import those native assets or Expo's OS modules.
// Any unexpected import (including the generated text fallback) fails this harness.
function nativeLoader(asset: NativeAsset, read: (uri: string) => Promise<string>) {
  const registered: string[] = [];
  const resolveAsset = vi.fn(() => asset);
  const exports: { loadLegalDocument?: typeof loadLegalDocument } = {};
  const source = readFileSync(new URL("./load-document.native.ts", import.meta.url), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports,
    require(name: string) {
      if (name === "expo-asset") return { Asset: { fromModule: resolveAsset } };
      if (name === "expo-file-system/legacy") return { readAsStringAsync: read };
      if (name === "./documents") return { isLocalLegalAssetUri };
      if (name.startsWith("../../../../assets/legal/") && name.endsWith(".txt")) {
        registered.push(name);
        return registered.length;
      }
      throw new Error(`Unexpected native legal import: ${name}`);
    },
  });
  const load = exports.loadLegalDocument;
  if (!load) throw new Error("Native legal loader export is missing");
  return { load, registered, resolveAsset };
}

it("reads every complete packaged native notice without downloading or importing text", async () => {
  const asset: NativeAsset = {
    uri: "https://unused.example/notices.txt",
    localUri: "file:///bundled/notices.txt",
    downloadAsync: vi.fn(),
  };
  const read = vi.fn(async () => "");
  const { load, registered, resolveAsset } = nativeLoader(asset, read);
  expect(read).not.toHaveBeenCalled();
  expect(resolveAsset).not.toHaveBeenCalled();
  expect(registered).toHaveLength(legalDocuments.length);
  for (const document of legalDocuments) {
    const moduleId = registered.indexOf(`../../../../assets/legal/${document.file}`) + 1;
    expect(moduleId).toBeGreaterThan(0);
    const original = readFileSync(
      new URL(`../../../../assets/legal/${document.file}`, import.meta.url),
      "utf8",
    );
    read.mockResolvedValueOnce(original);
    expect(await load(document)).toBe(original);
    expect(resolveAsset).toHaveBeenLastCalledWith(moduleId);
    expect(read).toHaveBeenLastCalledWith(asset.localUri);
  }
  expect(asset.downloadAsync).not.toHaveBeenCalled();
});

it("waits for an uncached native asset before reading its local copy", async () => {
  const asset: NativeAsset = {
    uri: "http://localhost:8081/assets/notices.txt",
    localUri: null,
    downloadAsync: vi.fn(async () => {
      expect(read).not.toHaveBeenCalled();
      asset.localUri = "file:///cache/notices.txt";
    }),
  };
  const read = vi.fn(async () => "Complete cached notices");
  const { load } = nativeLoader(asset, read);
  expect(await load(legalDocuments[0])).toBe("Complete cached notices");
  expect(asset.downloadAsync).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith("file:///cache/notices.txt");
});

it("rejects an unresolved remote native asset without passing it to the file reader", async () => {
  const asset: NativeAsset = {
    uri: "https://example.test/notices.txt",
    localUri: null,
    downloadAsync: vi.fn(async () => undefined),
  };
  const read = vi.fn(async () => "");
  const { load } = nativeLoader(asset, read);
  await expect(load(legalDocuments[0])).rejects.toThrow("LEGAL_ASSET_UNAVAILABLE");
  expect(read).not.toHaveBeenCalled();
});

it("propagates native cache failures and allows a later successful retry", async () => {
  const download = vi.fn(async () => {
    asset.localUri = "file:///cache/notices.txt";
  });
  const asset: NativeAsset = {
    uri: "http://localhost:8081/assets/notices.txt",
    localUri: null,
    downloadAsync: download,
  };
  const read = vi.fn(async () => "Complete cached notices");
  const { load } = nativeLoader(asset, read);
  download.mockRejectedValueOnce(new Error("cache unavailable"));
  await expect(load(legalDocuments[0])).rejects.toThrow("cache unavailable");
  expect(read).not.toHaveBeenCalled();
  expect(await load(legalDocuments[0])).toBe("Complete cached notices");
});
