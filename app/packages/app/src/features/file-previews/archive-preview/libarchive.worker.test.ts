import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { ARCHIVE_RUNTIME_ASSET_LIMIT } from "./worker-runtime";
import type { ArchiveWorkerResponse } from "./worker-runtime";

const capped = new Uint8Array(
  readFileSync(new URL("../../../../public/archive-preview/libarchive.wasm", import.meta.url)),
);
const archive = new Uint8Array(
  readFileSync(new URL("./fixtures/test_read_format_rar5_stored.rar", import.meta.url)),
);

async function receiver() {
  let receive!: (event: MessageEvent) => Promise<void>;
  const sent = vi.fn((_response: ArchiveWorkerResponse, _transfer?: Transferable[]) => undefined);
  const fetchAsset = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(capped),
  );
  vi.stubGlobal("addEventListener", (_type: string, listener: typeof receive) => {
    receive = listener;
  });
  vi.stubGlobal("postMessage", sent);
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("location", {
    href: "blob:https://webview.example/owned",
    origin: "https://webview.example",
  });
  vi.stubGlobal("fetch", fetchAsset);
  await import("./libarchive.worker");
  return {
    sent,
    fetchAsset,
    request: (data: unknown) => receive(new MessageEvent("message", { data })),
  };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("a Blob worker decodes the real capped binary without making a WASM fetch", async () => {
  const fixture = await receiver();
  await fixture.request({ bytes: archive, wasmBinary: capped });
  const listing = fixture.sent.mock.calls[0][0];
  expect(listing.ok).toBe(true);
  if (!listing.ok) throw new Error("Archive listing failed");
  const member = listing.result.members.find((entry: { directory: boolean }) => !entry.directory);
  if (!member) throw new Error("Archive fixture member missing");
  await fixture.request({ bytes: archive, selected: member.path, wasmBinary: capped });
  const selected = fixture.sent.mock.calls[1][0];
  expect(selected.ok).toBe(true);
  if (!selected.ok) throw new Error("Archive member decode failed");
  expect(new TextDecoder().decode(selected.result.selected)).toBe("hello libarchive test suite!\n");
  expect(fixture.fetchAsset).not.toHaveBeenCalled();
});

test.each(["changed", "empty", "oversized", "shared", "wrong-type", "ambiguous"])(
  "%s binary input is refused before decoding",
  async (failure) => {
    const fixture = await receiver();
    let wasmBinary: unknown = capped.slice();
    if (failure === "changed") {
      const changed = capped.slice();
      changed[10] ^= 1;
      wasmBinary = changed;
    }
    if (failure === "empty") wasmBinary = new Uint8Array();
    if (failure === "oversized") wasmBinary = new Uint8Array(ARCHIVE_RUNTIME_ASSET_LIMIT + 1);
    if (failure === "shared") wasmBinary = new Uint8Array(new SharedArrayBuffer(capped.length));
    if (failure === "wrong-type") wasmBinary = Array.from(capped.subarray(0, 3));
    const data =
      failure === "ambiguous"
        ? { bytes: archive, wasmBinary, wasmUrl: "https://foreign.example/runtime.wasm" }
        : { bytes: archive, wasmBinary };
    await fixture.request(data);
    expect(fixture.sent.mock.calls[0][0]).toMatchObject({
      ok: false,
      code: "ARCHIVE_RUNTIME_FAILED",
    });
    expect(fixture.fetchAsset).not.toHaveBeenCalled();
  },
);

test("the hash and decoder use an owned snapshot despite later writes to supplied bytes", async () => {
  const fixture = await receiver();
  const supplied = capped.slice();
  const digest = vi.fn((algorithm: string, bytes: Uint8Array<ArrayBuffer>) => {
    expect(bytes).not.toBe(supplied);
    supplied[10] ^= 1;
    return webcrypto.subtle.digest(algorithm, bytes);
  });
  vi.stubGlobal("crypto", { subtle: { digest } });
  await fixture.request({ bytes: archive, wasmBinary: supplied });
  expect(fixture.sent.mock.calls[0][0].ok).toBe(true);
  expect(digest).toHaveBeenCalledOnce();
});

test("ordinary URL mode retains same-origin and credential-free WASM loading", async () => {
  const fixture = await receiver();
  vi.stubGlobal("location", {
    href: "https://app.example/archive-preview/decoder.js",
    origin: "https://app.example",
  });
  await fixture.request({
    bytes: archive,
    wasmUrl: "https://app.example/archive-preview/libarchive.wasm",
  });
  expect(fixture.sent.mock.calls[0][0].ok).toBe(true);
  expect(String(fixture.fetchAsset.mock.calls[0][0])).toBe(
    "https://app.example/archive-preview/libarchive.wasm",
  );
  expect(fixture.fetchAsset.mock.calls[0][1]).toEqual({ credentials: "omit" });
  fixture.sent.mockClear();
  fixture.fetchAsset.mockClear();
  await fixture.request({ bytes: archive, wasmUrl: "https://foreign.example/libarchive.wasm" });
  expect(fixture.sent.mock.calls[0][0]).toMatchObject({
    ok: false,
    code: "ARCHIVE_RUNTIME_FAILED",
  });
  expect(fixture.fetchAsset).not.toHaveBeenCalled();
});
