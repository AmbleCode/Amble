// The bundled Video Editor's audio reading, under the packaged desktop app's own content policy.
// Waveforms, the export mix, beat and silence detection and auto-captions all decode media through
// decodeUrl, from the object URLs createAssetUrls makes. The policy refuses fetching a blob:
// address, so decoding must read the media without fetching it. The policy cannot be lifted once a
// document has it, so these tests have their own file.
import { beforeAll, expect, test } from "vitest";
import { applyPackagedRendererPolicy } from "@/test/packaged-renderer-policy";
import type { BrowserWindow } from "../../../../../../extensions/video-editor/client/dom";
import { decodeUrl } from "../../../../../../extensions/video-editor/client/audio/decode";
import { createAssetUrls } from "../../../../../../extensions/video-editor/client/media";
import type { VideoAsset } from "../../../../../../extensions/video-editor/shared/editor";

beforeAll(() => {
  applyPackagedRendererPolicy(["connect-src", "media-src"]);
});

const RATE = 8000;
const SECONDS = 0.5;

/** A mono 16-bit PCM WAV file holding a quiet tone. */
function wav(): Uint8Array {
  const frames = RATE * SECONDS;
  const bytes = new Uint8Array(44 + frames * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) =>
    [...value].forEach((char, index) => view.setUint8(at + index, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + frames * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, frames * 2, true);
  for (let frame = 0; frame < frames; frame += 1)
    view.setInt16(
      44 + frame * 2,
      Math.round(8000 * Math.sin((frame / RATE) * 440 * 2 * Math.PI)),
      true,
    );
  return bytes;
}

function assetUrls() {
  const file = wav();
  const browser = window as unknown as BrowserWindow;
  return createAssetUrls({
    browser,
    scope: { projectId: "project", workspaceId: "workspace" },
    // The host hands media over in base64 chunks; one chunk is enough here.
    read: async ({ offset }) => {
      const part = file.subarray(offset);
      return {
        data: btoa(Array.from(part, (byte) => String.fromCharCode(byte)).join("")),
        offset,
        length: part.length,
        eof: true,
      };
    },
  });
}

const asset = {
  id: "voice",
  kind: "audio",
  mime: "audio/wav",
  source: { kind: "store", key: "voice-key" },
} as unknown as VideoAsset;

test("the packaged policy refuses to fetch a blob address", async () => {
  const url = URL.createObjectURL(new Blob(["x"]));
  await expect(fetch(url)).rejects.toThrow();
  URL.revokeObjectURL(url);
});

test("media imported into the editor decodes to audio under the packaged policy", async () => {
  const urls = assetUrls();
  try {
    const url = await urls.resolve(asset);
    expect(url).toMatch(/^blob:/);
    const buffer = await decodeUrl(window as unknown as BrowserWindow, url, RATE);
    expect(buffer.duration).toBeCloseTo(SECONDS, 2);
  } finally {
    urls.dispose();
  }
});

test("an address the editor no longer holds reports a code instead of a refused fetch", async () => {
  const urls = assetUrls();
  const url = await urls.resolve(asset);
  urls.dispose();
  await expect(decodeUrl(window as unknown as BrowserWindow, url, RATE)).rejects.toThrow(
    "VIDEO_EDITOR_AUDIO_SOURCE_UNAVAILABLE",
  );
});
