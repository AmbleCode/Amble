import { readFile } from "node:fs/promises";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { expect, type Page } from "@playwright/test";
import { test } from "../support/fixtures";

const PROTOCOL_DIST_DIR = path.resolve(__dirname, "../../../protocol/dist");
const SERVED_PROTOCOL_FILES = new Set([
  "web-frame-codec.js",
  "frame-transport.js",
  "websocket-message-limit.js",
  "binary-frames/host-route.js",
]);

async function verifyProductionWebCodecInChromium(page: Page, bombB64: string, validText: string) {
  const origin = "https://paseo-codec-test.local";
  await page.route(`${origin}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/index.html") {
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<!doctype html><html><body></body></html>",
      });
      return;
    }
    const name = url.pathname.slice(1);
    if (SERVED_PROTOCOL_FILES.has(name)) {
      const source = await readFile(path.join(PROTOCOL_DIST_DIR, name), "utf8");
      await route.fulfill({
        status: 200,
        contentType: "application/javascript; charset=utf-8",
        body: source,
      });
      return;
    }
    await route.abort();
  });

  try {
    await page.goto(`${origin}/index.html`);
    return await page.evaluate(
      async ({ encodedBombB64, sampleText, codecModuleUrl }) => {
        const mod = (await import(codecModuleUrl)) as {
          createWebDeflateRawCodec: (options?: {
            DecompressionStream?: new (
              format: "deflate-raw",
            ) => TransformStream<Uint8Array, Uint8Array>;
          }) => {
            encode(input: Uint8Array): Promise<Uint8Array>;
            decode(input: Uint8Array, maxOutputBytes: number): Promise<Uint8Array>;
          } | null;
        };

        const NativeDecompressionStream = window.DecompressionStream;
        let maxSingleWriteBytes = 0;
        let inputBytesWritten = 0;
        let outputBytesProduced = 0;

        class MeasuringDecompressionStream {
          readonly readable: ReadableStream<Uint8Array>;
          readonly writable: WritableStream<Uint8Array>;
          constructor(format: "deflate-raw") {
            const inner = new NativeDecompressionStream(format);
            const innerWriter = inner.writable.getWriter();
            const innerReader = inner.readable.getReader();
            this.writable = new WritableStream<Uint8Array>({
              write(chunk) {
                inputBytesWritten += chunk.byteLength;
                if (chunk.byteLength > maxSingleWriteBytes) {
                  maxSingleWriteBytes = chunk.byteLength;
                }
                const bytes = new Uint8Array(chunk.byteLength);
                bytes.set(chunk);
                return innerWriter.write(bytes);
              },
              close: () => innerWriter.close(),
              abort: (reason) => innerWriter.abort(reason),
            });
            this.readable = new ReadableStream<Uint8Array>({
              async pull(controller) {
                const { value, done } = await innerReader.read();
                if (done) {
                  controller.close();
                  return;
                }
                outputBytesProduced += value.byteLength;
                controller.enqueue(value);
              },
              cancel(reason) {
                return innerReader.cancel(reason);
              },
            });
          }
        }

        // Exact-limit round-trip using production createWebDeflateRawCodec directly.
        const rawCodec = mod.createWebDeflateRawCodec();
        if (!rawCodec) throw new Error("createWebDeflateRawCodec returned null in Chromium");
        const encodedSample = await rawCodec.encode(new TextEncoder().encode(sampleText));
        const sampleByteLength = new TextEncoder().encode(sampleText).byteLength;
        const decodedExact = await rawCodec.decode(encodedSample, sampleByteLength);
        const exactMatch = new TextDecoder().decode(decodedExact) === sampleText;
        let rejectedBelowLimit = false;
        try {
          await rawCodec.decode(encodedSample, sampleByteLength - 1);
        } catch (err) {
          rejectedBelowLimit = /exceeded limit/.test(String(err));
        }

        // Bomb test using production createWebDeflateRawCodec with injected native stream spy.
        const bin = atob(encodedBombB64);
        const bombInput = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bombInput[i] = bin.charCodeAt(i);

        const measuredCodec = mod.createWebDeflateRawCodec({
          DecompressionStream: MeasuringDecompressionStream,
        });
        if (!measuredCodec) throw new Error("measured createWebDeflateRawCodec returned null");
        // Reset counters after constructor's format support probe.
        maxSingleWriteBytes = 0;
        inputBytesWritten = 0;
        outputBytesProduced = 0;

        let bombRejected = false;
        let bombError = "";
        try {
          await measuredCodec.decode(bombInput, 64 * 1024);
        } catch (err) {
          bombError = String(err);
          bombRejected = /exceeded limit/.test(bombError);
        }

        return {
          exactMatch,
          rejectedBelowLimit,
          bombRejected,
          bombError,
          maxSingleWriteBytes,
          inputBytesWritten,
          totalInputBytes: bombInput.byteLength,
          outputBytesProduced,
        };
      },
      { encodedBombB64: bombB64, sampleText: validText, codecModuleUrl: "/web-frame-codec.js" },
    );
  } finally {
    await page.unroute(`${origin}/**`);
  }
}

test.describe("Web frame codec in browser", () => {
  test.describe.configure({ timeout: 240_000 });

  test("bounds Chromium decompression allocation using the production web frame codec", async ({
    page,
  }) => {
    const bombB64 = deflateRawSync(Buffer.alloc(20 * 1024 * 1024), { level: 9 }).toString("base64");
    const sampleText = "Amble Chromium deflate-raw boundary check 🚀 ".repeat(200);
    const result = await verifyProductionWebCodecInChromium(page, bombB64, sampleText);

    expect(result.exactMatch).toBe(true);
    expect(result.rejectedBelowLimit).toBe(true);
    expect(result.bombRejected).toBe(true);
    expect(result.maxSingleWriteBytes).toBeGreaterThan(0);
    expect(result.maxSingleWriteBytes).toBeLessThanOrEqual(1024);
    expect(result.inputBytesWritten).toBeLessThan(result.totalInputBytes);
    expect(result.outputBytesProduced).toBeLessThan(4 * 1024 * 1024);
  });
});
