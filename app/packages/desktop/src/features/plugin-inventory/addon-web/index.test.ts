import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configuredPluginFolder } from "../addon-runtime/index.js";
import { createAddonWebServer } from "./index.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const entry = (text: string) => ({
  bytes: Buffer.byteLength(text),
  sha256: createHash("sha256").update(text).digest("hex"),
});

async function installed(files: Record<string, string>, listed = files) {
  const home = await mkdtemp(path.join(os.tmpdir(), "addon-web-"));
  roots.push(home);
  const root = path.join(home, "addons", "video-editor-1.0.0-0123abcd", "editor-web");
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), text);
  }
  await writeFile(
    path.join(root, "manifest.json"),
    JSON.stringify({
      files: Object.fromEntries(Object.entries(listed).map(([name, text]) => [name, entry(text)])),
    }),
  );
  await writeFile(path.join(root, "..", "secret.txt"), "secret");
  const warnings: string[] = [];
  const server = createAddonWebServer({
    addonsDirectory: path.join(home, "none"),
    downloadsDirectory: path.join(home, "addons"),
    ancestors: ["paseo:"],
    warn: (message) => warnings.push(message),
  });
  return { server, warnings };
}

const get = async (server: ReturnType<typeof createAddonWebServer>, url: string) =>
  server.respond(new URL(url));

describe("add-on web interfaces", () => {
  it("serves listed files on the add-on origin with a policy that has no network", async () => {
    const { server } = await installed({ "index.html": "<p>hi</p>", "assets/a.js": "1" });
    const page = await get(server, "paseo://addon-video-editor/");
    expect(await page!.text()).toBe("<p>hi</p>");
    const policy = page!.headers.get("content-security-policy")!;
    expect(policy).toContain("connect-src 'self' data: blob:");
    expect(policy).not.toMatch(/https?:/u);
    expect(policy).toContain("frame-ancestors paseo:");
    const script = await get(server, "paseo://addon-video-editor/assets/a.js");
    expect(script!.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
  });

  it("serves nothing that is not listed", async () => {
    const { server } = await installed(
      { "index.html": "a", "extra.js": "b" },
      { "index.html": "a" },
    );
    for (const url of [
      "paseo://addon-video-editor/extra.js",
      "paseo://addon-video-editor/manifest.json",
      "paseo://addon-video-editor/%2e%2e%2fsecret.txt",
      "paseo://addon-video-editor/__proto__",
      "paseo://addon-video-editor/_expo/static/js/web/index.js",
      "paseo://addon-other/index.html",
    ]) {
      expect((await get(server, url))!.status, url).toBe(404);
    }
  });

  it("refuses a file that no longer matches the manifest", async () => {
    const { server, warnings } = await installed(
      { "index.html": "changed" },
      { "index.html": "a" },
    );
    expect((await get(server, "paseo://addon-video-editor/index.html"))!.status).toBe(404);
    expect(warnings.join()).toContain("ADDON_WEB_FILE_DAMAGED");
  });

  it("answers the status address on the app origin and leaves app files alone", async () => {
    const { server } = await installed({ "index.html": "a" });
    const status = await get(server, "paseo://app/addon-web-status/video-editor");
    expect(await status!.json()).toEqual({
      addon: "video-editor",
      origin: "paseo://addon-video-editor",
      installed: true,
    });
    expect((await get(server, "paseo://app/addon-web-status/other"))!.status).toBe(404);
    expect(server.respond(new URL("paseo://app/index.html"))).toBeNull();
  });
});

describe("add-on web interfaces from an installed plugin", () => {
  it("serves the folder the daemon records for the plugin, ahead of an older download", async () => {
    const home = await mkdtemp(path.join(os.tmpdir(), "addon-web-plugin-"));
    roots.push(home);
    const checkout = path.join(home, "plugins", "video-editor", "0123", "checkout");
    for (const [folder, text] of [
      [checkout, "installed"],
      [path.join(home, "addons", "video-editor-1.0.0-0123abcd"), "old"],
    ] as const) {
      await mkdir(path.join(folder, "editor-web"), { recursive: true });
      await writeFile(path.join(folder, "editor-web", "index.html"), text);
      await writeFile(
        path.join(folder, "editor-web", "manifest.json"),
        JSON.stringify({ files: { "index.html": entry(text) } }),
      );
    }
    const server = createAddonWebServer({
      addonsDirectory: path.join(home, "none"),
      downloadsDirectory: path.join(home, "addons"),
      pluginFolder: (id) => configuredPluginFolder(home, id),
      ancestors: ["paseo:"],
    });
    const page = async () => (await get(server, "paseo://addon-video-editor/"))!.text();
    expect(await page()).toBe("old");
    await writeFile(
      path.join(home, "config.json"),
      JSON.stringify({ plugins: { "video-editor": { source: "directory", path: checkout } } }),
    );
    expect(await page()).toBe("installed");
  });

  it("serves an isolated add-on with cross-origin isolation headers and eval, and no other add-on", async () => {
    const home = await mkdtemp(path.join(os.tmpdir(), "addon-web-"));
    roots.push(home);
    const root = path.join(home, "addons", "amble-daw-1.0.0-0123abcd", "editor-web");
    await mkdir(root, { recursive: true });
    await writeFile(path.join(root, "index.html"), "<p>daw</p>");
    await writeFile(
      path.join(root, "manifest.json"),
      JSON.stringify({ files: { "index.html": entry("<p>daw</p>") } }),
    );
    const server = createAddonWebServer({
      addonsDirectory: path.join(home, "none"),
      downloadsDirectory: path.join(home, "addons"),
      ancestors: ["paseo:"],
    });
    const page = await get(server, "paseo://addon-amble-daw/index.html");
    expect(await page!.text()).toBe("<p>daw</p>");
    expect(page!.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(page!.headers.get("cross-origin-embedder-policy")).toBe("require-corp");
    expect(page!.headers.get("cross-origin-resource-policy")).toBe("same-origin");
    const policy = page!.headers.get("content-security-policy")!;
    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toContain("connect-src 'self' data: blob:");
    const status = await get(server, "paseo://app/addon-web-status/amble-daw");
    expect(((await status!.json()) as { origin: string }).origin).toBe("paseo://addon-amble-daw");
    // The video editor keeps the closed policy and no isolation headers.
    const { server: other } = await installed({ "index.html": "x" });
    const editor = await get(other, "paseo://addon-video-editor/index.html");
    expect(editor!.headers.get("cross-origin-opener-policy")).toBeNull();
    expect(editor!.headers.get("content-security-policy")).not.toContain("'unsafe-eval'");
  });
});
