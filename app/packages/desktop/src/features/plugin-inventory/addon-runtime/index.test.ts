import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  ADDON_RUNTIME_FILE_DAMAGED,
  ADDON_RUNTIME_FILE_MISSING,
  bundledAddonsDirectory,
  createAddonRuntimeServer,
  newestAddonDownload,
} from "./index";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/** An add-ons folder holding the Video Editor's runtime files and their provenance. */
async function addons(override: { tamper?: string; omit?: string } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "addon-runtime-"));
  roots.push(root);
  const vendor = path.join(root, "video-editor", "vendor");
  await mkdir(vendor, { recursive: true });
  const files: Record<string, { bytes: number; sha256: string }> = {};
  for (const name of [
    "transformers-amble.js",
    "ort-wasm-simd-threaded.mjs",
    "ort-wasm-simd-threaded.wasm",
    "LICENSE-onnxruntime.txt",
  ]) {
    const bytes = Buffer.from(`contents of ${name}`);
    files[name] = { bytes: bytes.length, sha256: sha(bytes) };
    if (name === override.omit) continue;
    await writeFile(
      path.join(vendor, name),
      name === override.tamper ? Buffer.from("changed") : bytes,
    );
  }
  await writeFile(path.join(vendor, "PROVENANCE.json"), JSON.stringify({ files }));
  return root;
}

function server(root: string) {
  const warnings: string[] = [];
  return {
    warnings,
    runtime: createAddonRuntimeServer({
      addonsDirectory: root,
      warn: (line) => warnings.push(line),
    }),
  };
}

describe("add-on runtime files on the app origin", () => {
  test("serves each caption runtime file with its type, byte for byte", async () => {
    const { runtime } = server(await addons());
    const script = await runtime.respond("/addon-runtime/video-editor/transformers-amble.js")!;
    expect(script.status).toBe(200);
    expect(script.headers.get("content-type")).toContain("text/javascript");
    expect(script.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await script.text()).toBe("contents of transformers-amble.js");
    const glue = await runtime.respond("/addon-runtime/video-editor/ort-wasm-simd-threaded.mjs")!;
    expect(glue.headers.get("content-type")).toContain("text/javascript");
    const wasm = await runtime.respond("/addon-runtime/video-editor/ort-wasm-simd-threaded.wasm")!;
    expect(wasm.headers.get("content-type")).toBe("application/wasm");
  });

  test("leaves every other app path to the app", () => {
    const { runtime } = server("/nowhere");
    expect(runtime.respond("/")).toBeNull();
    expect(runtime.respond("/index.html")).toBeNull();
    expect(runtime.respond("/_expo/static/js/web/entry.js")).toBeNull();
  });

  test("serves nothing it was not told to: other files, other add-ons, traversal", async () => {
    const { runtime } = server(await addons());
    for (const pathname of [
      "/addon-runtime/video-editor/LICENSE-onnxruntime.txt",
      "/addon-runtime/video-editor/PROVENANCE.json",
      "/addon-runtime/amble-design/transformers-amble.js",
      "/addon-runtime/video-editor/../video-editor/transformers-amble.js",
      "/addon-runtime/video-editor/vendor/transformers-amble.js",
      "/addon-runtime/video-editor/",
      "/addon-runtime/",
    ]) {
      expect((await runtime.respond(pathname)!).status, pathname).toBe(404);
    }
  });

  test("a prototype name is not an entry at either level", async () => {
    const { runtime } = server(await addons());
    for (const pathname of [
      "/addon-runtime/__proto__/transformers-amble.js",
      "/addon-runtime/constructor/name",
      "/addon-runtime/toString/name",
      "/addon-runtime/video-editor/__proto__",
      "/addon-runtime/video-editor/constructor",
      "/addon-runtime/video-editor/hasOwnProperty",
      "/addon-runtime/video-editor/valueOf",
    ]) {
      expect((await runtime.respond(pathname)!).status, pathname).toBe(404);
    }
    // The named files still serve, so the own-property check is not refusing everything.
    expect(
      (await runtime.respond("/addon-runtime/video-editor/transformers-amble.js")!).status,
    ).toBe(200);
  });

  test("a file that differs from its provenance is refused and logged with a code", async () => {
    const { runtime, warnings } = server(await addons({ tamper: "transformers-amble.js" }));
    const response = await runtime.respond("/addon-runtime/video-editor/transformers-amble.js")!;
    expect(response.status).toBe(404);
    expect(warnings).toEqual([expect.stringContaining(ADDON_RUNTIME_FILE_DAMAGED)]);
  });

  test("a missing file is refused and logged with a code", async () => {
    const { runtime, warnings } = server(await addons({ omit: "ort-wasm-simd-threaded.wasm" }));
    const response = await runtime.respond(
      "/addon-runtime/video-editor/ort-wasm-simd-threaded.wasm",
    )!;
    expect(response.status).toBe(404);
    expect(warnings).toEqual([expect.stringContaining(ADDON_RUNTIME_FILE_MISSING)]);
  });

  test("the shipped add-ons are the installer's copy, or the source folder in development", () => {
    expect(
      bundledAddonsDirectory({ isPackaged: true, resourcesPath: "/r", mainDirectory: "/m/dist" }),
    ).toBe(path.join("/r", "addons"));
    expect(
      bundledAddonsDirectory({
        isPackaged: false,
        resourcesPath: "/r",
        mainDirectory: path.join("/app", "packages", "desktop", "dist"),
      }),
    ).toBe(path.resolve("/app", "extensions"));
  });

  test("the real Video Editor runtime in this checkout passes the provenance check", async () => {
    const { runtime, warnings } = server(path.resolve(__dirname, "../../../../../../extensions"));
    for (const name of [
      "transformers-amble.js",
      "ort-wasm-simd-threaded.mjs",
      "ort-wasm-simd-threaded.wasm",
    ]) {
      expect((await runtime.respond(`/addon-runtime/video-editor/${name}`)!).status, name).toBe(
        200,
      );
    }
    expect(warnings).toEqual([]);
  });
});

describe("add-on runtime files from an add-on download", () => {
  /** `<home>/addons` holding Video Editor downloads named as the add-on installer names them. */
  async function downloads(versions: Record<string, string>) {
    const root = await mkdtemp(path.join(os.tmpdir(), "addon-downloads-"));
    roots.push(root);
    for (const [version, contents] of Object.entries(versions)) {
      const vendor = path.join(root, `video-editor-${version}-0a1b2c3d`, "vendor");
      await mkdir(vendor, { recursive: true });
      const bytes = Buffer.from(contents);
      await writeFile(path.join(vendor, "transformers-amble.js"), bytes);
      await writeFile(
        path.join(vendor, "PROVENANCE.json"),
        JSON.stringify({
          files: { "transformers-amble.js": { bytes: bytes.length, sha256: sha(bytes) } },
        }),
      );
    }
    return root;
  }

  test("picks the newest download by version, ignoring other folders", async () => {
    const root = await downloads({ "0.1.0": "a", "0.2.0-preview.3": "b", "0.10.0": "c" });
    await mkdir(path.join(root, "video-editor-latest-0a1b2c3d"));
    await mkdir(path.join(root, "video-editor-9.9.9"));
    expect(await newestAddonDownload(root, "video-editor")).toBe(
      path.join(root, "video-editor-0.10.0-0a1b2c3d"),
    );
    expect(await newestAddonDownload(root, "amble-design")).toBeNull();
    expect(await newestAddonDownload(path.join(root, "missing"), "video-editor")).toBeNull();
  });

  test("serves a downloaded add-on's runtime when nothing ships beside the app", async () => {
    const root = await downloads({ "0.2.0": "downloaded runtime" });
    const runtime = createAddonRuntimeServer({
      addonsDirectory: path.join(root, "no-installer-copy"),
      downloadsDirectory: root,
      warn: () => {},
    });
    const response = await runtime.respond("/addon-runtime/video-editor/transformers-amble.js")!;
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("downloaded runtime");
  });

  test("a damaged download is refused, not swapped for another copy", async () => {
    const root = await downloads({ "0.2.0": "downloaded runtime" });
    await writeFile(
      path.join(root, "video-editor-0.2.0-0a1b2c3d", "vendor", "transformers-amble.js"),
      "tampered",
    );
    const warnings: string[] = [];
    const runtime = createAddonRuntimeServer({
      addonsDirectory: await addons(),
      downloadsDirectory: root,
      warn: (line) => warnings.push(line),
    });
    const response = await runtime.respond("/addon-runtime/video-editor/transformers-amble.js")!;
    expect(response.status).toBe(404);
    expect(warnings).toEqual([expect.stringContaining(ADDON_RUNTIME_FILE_DAMAGED)]);
  });
});
