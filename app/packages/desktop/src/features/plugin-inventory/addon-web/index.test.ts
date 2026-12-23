import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAddonWebProfiles } from "./capabilities.js";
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

  it("serves a plugin that declares webApp only after the person approved it", async () => {
    const home = await mkdtemp(path.join(os.tmpdir(), "addon-web-"));
    roots.push(home);
    const folder = path.join(home, "plugin");
    const root = path.join(folder, "editor-web");
    await mkdir(root, { recursive: true });
    await writeFile(path.join(root, "index.html"), "<p>daw</p>");
    await writeFile(
      path.join(root, "manifest.json"),
      JSON.stringify({ files: { "index.html": entry("<p>daw</p>") } }),
    );
    const declare = (webApp: unknown) =>
      writeFile(
        path.join(folder, "amble-plugin.json"),
        JSON.stringify({ id: "amble-daw", name: "Amble DAW", webApp }),
      );
    await declare({ isolated: true, scriptEval: true });
    const consent = vi.fn(async () => true);
    const profiles = createAddonWebProfiles({
      pluginFolder: async (id) => (id === "amble-daw" ? folder : null),
      grantsFile: path.join(home, "grants.json"),
      consent,
    });
    const server = createAddonWebServer({
      addonsDirectory: path.join(home, "none"),
      pluginFolder: async (id) => (id === "amble-daw" ? folder : null),
      ancestors: ["paseo:"],
      profiles,
    });
    const page = await get(server, "paseo://addon-amble-daw/index.html");
    expect(await page!.text()).toBe("<p>daw</p>");
    expect(page!.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(page!.headers.get("cross-origin-embedder-policy")).toBe("require-corp");
    expect(page!.headers.get("content-security-policy")).toContain("'unsafe-eval'");
    expect(page!.headers.get("content-security-policy")).toContain(
      "connect-src 'self' data: blob:",
    );
    await get(server, "paseo://addon-amble-daw/index.html");
    expect(consent).toHaveBeenCalledTimes(1);
    // A plugin that never declared webApp, or an unknown one, is not served.
    expect((await get(server, "paseo://addon-other/index.html"))!.status).toBe(404);
    // Asking for more later asks again.
    await declare({ isolated: true, scriptEval: true, midi: true });
    await get(server, "paseo://addon-amble-daw/index.html");
    expect(consent).toHaveBeenCalledTimes(2);
  });

  it("refuses a plugin when the person declines, and ignores a malformed declaration", async () => {
    const home = await mkdtemp(path.join(os.tmpdir(), "addon-web-"));
    roots.push(home);
    const folder = path.join(home, "plugin");
    await mkdir(path.join(folder, "editor-web"), { recursive: true });
    await writeFile(path.join(folder, "editor-web", "index.html"), "x");
    await writeFile(
      path.join(folder, "editor-web", "manifest.json"),
      JSON.stringify({ files: { "index.html": entry("x") } }),
    );
    const make = (webApp: unknown, answer: boolean) => {
      const consent = vi.fn(async () => answer);
      return writeFile(
        path.join(folder, "amble-plugin.json"),
        JSON.stringify({ id: "p", webApp }),
      ).then(() => ({
        consent,
        server: createAddonWebServer({
          addonsDirectory: path.join(home, "none"),
          ancestors: ["paseo:"],
          profiles: createAddonWebProfiles({
            pluginFolder: async () => folder,
            grantsFile: path.join(home, "grants.json"),
            consent,
          }),
        }),
      }));
    };
    const declined = await make({ isolated: true }, false);
    expect((await get(declined.server, "paseo://addon-p/index.html"))!.status).toBe(404);
    await get(declined.server, "paseo://addon-p/index.html");
    expect(declined.consent).toHaveBeenCalledTimes(1);
    const typo = await make({ isolatd: true }, true);
    expect((await get(typo.server, "paseo://addon-p/index.html"))!.status).toBe(404);
    expect(typo.consent).not.toHaveBeenCalled();
  });
});
