import type { PluginFile } from "@getpaseo/plugin/client";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { View } from "react-native";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BuiltinFilePanelView } from "./builtin";
import { filePanelCatalog } from "./catalog";
import type { BuiltinFilePanelProps } from "./panels";
import { resolveFilePanel } from "./resolve";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
beforeEach(() => vi.stubGlobal("React", React));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

const AVIF =
  "AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAACQAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAABgAAAAQAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAsbWRhdBIACgg4EO/tICGg0jIWGUJjBMAANAAArr8QTAeEOijX9F0L6A==";

/** A one second 8 kHz mono tone. */
function wav(): Uint8Array {
  const samples = 8000;
  const view = new DataView(new ArrayBuffer(44 + samples * 2));
  const text = (at: number, value: string) =>
    [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) view.setInt16(44 + i * 2, Math.sin(i / 3) * 8000, true);
  return new Uint8Array(view.buffer);
}

/** A 2x2 24-bit bitmap. */
function bmp(): Uint8Array {
  const view = new DataView(new ArrayBuffer(70));
  view.setUint16(0, 0x424d);
  view.setUint32(2, 70, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, 2, true);
  view.setInt32(22, 2, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  return new Uint8Array(view.buffer);
}

/** An icon holding that bitmap: doubled height, one-bit mask rows. */
function ico(): Uint8Array {
  const dib = new Uint8Array(40 + 16 + 8);
  dib.set(bmp().subarray(14, 54));
  new DataView(dib.buffer).setInt32(8, 4, true);
  const out = new Uint8Array(22 + dib.length);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  out[6] = 2;
  out[7] = 2;
  view.setUint16(10, 1, true);
  view.setUint16(12, 24, true);
  view.setUint32(14, dib.length, true);
  view.setUint32(18, 22, true);
  out.set(dib, 22);
  return out;
}

function open(name: string, bytes: Uint8Array, mimeType: string, size = bytes.length) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mimeType }));
  const file = {
    path: `/repo/${name}`,
    name,
    extension: name.split(".").pop(),
    size,
    mimeType,
    url: async () => url,
    watch: () => () => {},
  } as unknown as PluginFile;
  const kind = mimeType.startsWith("image/") ? "image" : "binary";
  const { panel } = resolveFilePanel({
    file: { path: file.path, kind },
    candidates: filePanelCatalog([]),
    associations: {},
  });
  if (!panel?.builtin) throw new Error(`no built-in panel for ${name}`);
  const props = {
    file,
    host: { id: "host" },
    workspaceId: "workspace",
    params: { path: file.path },
  } as unknown as BuiltinFilePanelProps;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <View style={FRAME}>
        <BuiltinFilePanelView panel={panel} {...props} />
      </View>,
    ),
  );
}

const FRAME = { width: 600, height: 300 };

test("an audio file opens with the player, which plays it", async () => {
  open("tone.wav", wav(), "audio/wav");
  const toggle = page.getByTestId("agent-artifact-upload-audio-toggle");
  await expect.element(page.getByText("0:00 / 0:01")).toBeVisible();
  await toggle.click();
  await expect.element(toggle).toHaveTextContent("Pause");
});

test("an audio file over the size limit is not read", async () => {
  open("long.mp3", new Uint8Array(1), "audio/mpeg", 60 * 1024 * 1024);
  await expect.element(page.getByText("This file is too large to display")).toBeVisible();
});

test.each([
  ["a.avif", Uint8Array.from(atob(AVIF), (c) => c.charCodeAt(0)), "image/avif"],
  ["a.bmp", bmp(), "image/bmp"],
  ["a.ico", ico(), "image/x-icon"],
])("%s is drawn by the image panel", async (name, bytes, mimeType) => {
  open(name, bytes, mimeType);
  await vi.waitFor(
    () => {
      const image = container!.querySelector("img");
      expect(image?.complete).toBe(true);
      expect(image?.naturalWidth).toBeGreaterThan(0);
    },
    { timeout: 10_000 },
  );
});
