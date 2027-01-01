import { createHash } from "node:crypto";
import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import {
  AddonDownloadError,
  installAddonDownload,
  previousReleaseVersion,
  publishedChecksum,
  validateAddonRequest,
  type AddonDownloadRequest,
  type AddonPluginPort,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const BASE = "https://github.com/AmbleCode/amble-plugins/releases/download/design-v0.1.0/";

async function archiveBytes(id: string, files: Record<string, string>): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(`${id}/${name}`, content);
  return zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
}

function respond(url: string, body: Buffer | string): Response {
  const response = new Response(body, { status: 200 });
  Object.defineProperty(response, "url", { value: url });
  return response;
}

function requestFor(bytes: Buffer, overrides: Partial<AddonDownloadRequest> = {}) {
  return {
    id: "amble-design",
    version: "0.1.0",
    url: `${BASE}amble-design-0.1.0.zip`,
    checksumsUrl: `${BASE}SHA256SUMS-amble-design.txt`,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    ...overrides,
  } satisfies AddonDownloadRequest;
}

describe("installAddonDownload", () => {
  let home: string;
  beforeEach(async () => {
    home = await createTempDir("addon-download-", { cleanup: "manual" });
  });
  afterEach(async () => {
    await removeTempDir(home);
  });

  function port(id = "amble-design") {
    const installed: string[] = [];
    const plugins: AddonPluginPort = {
      inspectDirectory: vi.fn(async () => ({ id })),
      installDirectory: vi.fn(async ({ path: directory }) => {
        installed.push(directory);
        return { id, enabled: true, status: "running" } as unknown as PluginListItem;
      }),
    };
    return { plugins, installed };
  }

  function fetcher(bytes: Buffer, checksums: string): typeof fetch {
    return vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      return url.endsWith(".zip") ? respond(url, bytes) : respond(url, checksums);
    }) as unknown as typeof fetch;
  }

  it("downloads, verifies, extracts into permanent storage, installs and enables", async () => {
    const bytes = await archiveBytes("amble-design", {
      "paseo-plugin.json": '{"id":"amble-design"}',
      "dist/index.js": "export {}",
    });
    const request = requestFor(bytes);
    const { plugins, installed } = port();

    const plugin = await installAddonDownload({
      request,
      plugins,
      home,
      fetcher: fetcher(bytes, `${request.sha256}  amble-design-0.1.0.zip\n`),
    });

    expect(plugin.id).toBe("amble-design");
    expect(installed).toHaveLength(1);
    expect(path.dirname(installed[0])).toBe(path.join(home, "addons"));
    expect(await readFile(path.join(installed[0], "paseo-plugin.json"), "utf8")).toBe(
      '{"id":"amble-design"}',
    );
    expect(await readFile(path.join(installed[0], "dist", "index.js"), "utf8")).toBe("export {}");
    expect(await readdir(path.join(home, "addons", ".downloads"))).toEqual([]);
  });

  it("installs nothing when the published checksum differs from the request", async () => {
    const bytes = await archiveBytes("amble-design", { "paseo-plugin.json": "{}" });
    const request = requestFor(bytes);
    const { plugins } = port();

    await expect(
      installAddonDownload({
        request,
        plugins,
        home,
        fetcher: fetcher(bytes, `${"0".repeat(64)}  amble-design-0.1.0.zip\n`),
      }),
    ).rejects.toMatchObject({ code: "ADDON_DOWNLOAD_CHECKSUM" });
    expect(plugins.installDirectory).not.toHaveBeenCalled();
  });

  it("rejects bytes that do not match the checksum", async () => {
    const bytes = await archiveBytes("amble-design", { "paseo-plugin.json": "{}" });
    const tampered = await archiveBytes("amble-design", { "paseo-plugin.json": "{ }" });
    const request = requestFor(bytes);
    const { plugins } = port();

    await expect(
      installAddonDownload({
        request,
        plugins,
        home,
        fetcher: fetcher(tampered, `${request.sha256}  amble-design-0.1.0.zip\n`),
      }),
    ).rejects.toMatchObject({ code: "ADDON_DOWNLOAD_CHECKSUM" });
    expect(plugins.installDirectory).not.toHaveBeenCalled();
  });

  it("removes the extracted folder when the package is a different add-on", async () => {
    const bytes = await archiveBytes("amble-design", { "paseo-plugin.json": "{}" });
    const request = requestFor(bytes);
    const { plugins } = port("something-else");

    await expect(
      installAddonDownload({
        request,
        plugins,
        home,
        fetcher: fetcher(bytes, `${request.sha256}  amble-design-0.1.0.zip\n`),
      }),
    ).rejects.toMatchObject({ code: "ADDON_DOWNLOAD_PACKAGE" });
    expect(plugins.installDirectory).not.toHaveBeenCalled();
    expect(
      (await readdir(path.join(home, "addons"))).filter((name) => !name.startsWith(".")),
    ).toEqual([]);
  });

  it("removes the extracted folder when installation fails", async () => {
    const bytes = await archiveBytes("amble-design", { "paseo-plugin.json": "{}" });
    const request = requestFor(bytes);
    const { plugins } = port();
    vi.mocked(plugins.installDirectory).mockRejectedValueOnce(new Error("already configured"));

    await expect(
      installAddonDownload({
        request,
        plugins,
        home,
        fetcher: fetcher(bytes, `${request.sha256}  amble-design-0.1.0.zip\n`),
      }),
    ).rejects.toThrow("already configured");
    expect(
      (await readdir(path.join(home, "addons"))).filter((name) => !name.startsWith(".")),
    ).toEqual([]);
  });

  it("shares one install between concurrent requests for the same add-on", async () => {
    const bytes = await archiveBytes("amble-design", { "paseo-plugin.json": "{}" });
    const request = requestFor(bytes);
    const { plugins } = port();
    const download = fetcher(bytes, `${request.sha256}  amble-design-0.1.0.zip\n`);

    await Promise.all([
      installAddonDownload({ request, plugins, home, fetcher: download }),
      installAddonDownload({ request, plugins, home, fetcher: download }),
    ]);

    expect(plugins.installDirectory).toHaveBeenCalledTimes(1);
  });
});

describe("installAddonDownload updates", () => {
  let home: string;
  beforeEach(async () => {
    home = await createTempDir("addon-update-", { cleanup: "manual" });
  });
  afterEach(async () => {
    await removeTempDir(home);
  });

  const UPDATE_BASE =
    "https://github.com/AmbleCode/amble-plugins/releases/download/amble-design-v0.2.0/";

  function updateRequest(bytes: Buffer, version = "0.2.0") {
    return requestFor(bytes, {
      version,
      url: `${UPDATE_BASE}amble-design-${version}.zip`,
      checksumsUrl: `${UPDATE_BASE}SHA256SUMS-amble-design.txt`,
    });
  }

  function updatePort(existingPath: string) {
    const plugins: AddonPluginPort = {
      inspectDirectory: vi.fn(async () => ({ id: "amble-design" })),
      installDirectory: vi.fn(async () => {
        throw new Error("already configured");
      }),
      addonSource: vi.fn(async () => ({ path: existingPath })),
      replaceAddonDirectory: vi.fn(
        async ({ id }) => ({ id, enabled: true, status: "running" }) as unknown as PluginListItem,
      ),
    };
    return plugins;
  }

  function download(bytes: Buffer, request: AddonDownloadRequest): typeof fetch {
    return vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      return url.endsWith(".zip")
        ? respond(url, bytes)
        : respond(url, `${request.sha256}  amble-design-${request.version}.zip\n`);
    }) as unknown as typeof fetch;
  }

  it("replaces its own earlier release install with a newer version and removes the old folder", async () => {
    const previous = path.join(home, "addons", "amble-design-0.1.0-1a2b3c4d");
    await mkdir(previous, { recursive: true });
    const bytes = await archiveBytes("amble-design", {
      "paseo-plugin.json": '{"id":"amble-design"}',
      "package.json": '{"version":"0.2.0"}',
    });
    const request = updateRequest(bytes);
    const plugins = updatePort(previous);

    await installAddonDownload({ request, plugins, home, fetcher: download(bytes, request) });

    expect(plugins.installDirectory).not.toHaveBeenCalled();
    const call = vi.mocked(plugins.replaceAddonDirectory!).mock.calls[0][0];
    expect(call.id).toBe("amble-design");
    expect(path.basename(call.path)).toMatch(/^amble-design-0\.2\.0-[0-9a-f]{8}$/u);
    await expect(readdir(previous)).rejects.toThrow();
  });

  it("refuses an equal or older version before downloading anything", async () => {
    const previous = path.join(home, "addons", "amble-design-0.2.0-1a2b3c4d");
    for (const version of ["0.2.0", "0.1.9", "0.2.0-preview.9"]) {
      const bytes = await archiveBytes("amble-design", { "paseo-plugin.json": "{}" });
      const request = updateRequest(bytes, version);
      const plugins = updatePort(previous);
      const fetcher = download(bytes, request);
      await expect(installAddonDownload({ request, plugins, home, fetcher })).rejects.toMatchObject(
        { code: "ADDON_DOWNLOAD_CURRENT" },
      );
      expect(fetcher).not.toHaveBeenCalled();
      expect(plugins.replaceAddonDirectory).not.toHaveBeenCalled();
    }
  });

  it("leaves a plugin installed from another source alone", async () => {
    for (const other of [
      path.join(home, "plugins", "amble-design"),
      path.join(home, "addons", "amble-design"),
      path.join(home, "addons", "nested", "amble-design-0.1.0-1a2b3c4d"),
      path.join(home, "addons", "amble-design-0.1.0-notahex1"),
    ]) {
      const bytes = await archiveBytes("amble-design", { "paseo-plugin.json": "{}" });
      const request = updateRequest(bytes);
      const plugins = updatePort(other);
      await expect(
        installAddonDownload({ request, plugins, home, fetcher: download(bytes, request) }),
      ).rejects.toMatchObject({ code: "ADDON_DOWNLOAD_OTHER_SOURCE" });
      expect(plugins.replaceAddonDirectory).not.toHaveBeenCalled();
    }
  });

  it("rejects a package whose own version differs from the request and keeps the old copy", async () => {
    const previous = path.join(home, "addons", "amble-design-0.1.0-1a2b3c4d");
    await mkdir(previous, { recursive: true });
    const bytes = await archiveBytes("amble-design", {
      "paseo-plugin.json": "{}",
      "package.json": '{"version":"0.1.5"}',
    });
    const request = updateRequest(bytes);
    const plugins = updatePort(previous);
    await expect(
      installAddonDownload({ request, plugins, home, fetcher: download(bytes, request) }),
    ).rejects.toMatchObject({ code: "ADDON_DOWNLOAD_PACKAGE" });
    expect(plugins.replaceAddonDirectory).not.toHaveBeenCalled();
    expect(await readdir(path.join(home, "addons"))).toContain("amble-design-0.1.0-1a2b3c4d");
  });
});

describe("installAddonDownload updates a bundled add-on", () => {
  let home: string;
  let bundledRoot: string;
  beforeEach(async () => {
    home = await createTempDir("addon-bundled-home-", { cleanup: "manual" });
    bundledRoot = await createTempDir("addon-bundled-root-", { cleanup: "manual" });
  });
  afterEach(async () => {
    await removeTempDir(home);
    await removeTempDir(bundledRoot);
  });

  const BUNDLED_BASE =
    "https://github.com/AmbleCode/amble-plugins/releases/download/amble-design-v0.2.0/";

  function bundledPort(bundledPath: string, bundledVersion?: string) {
    const plugins: AddonPluginPort = {
      inspectDirectory: vi.fn(async () => ({ id: "amble-design" })),
      installDirectory: vi.fn(async () => {
        throw new Error("already configured");
      }),
      addonSource: vi.fn(async () => ({
        path: bundledPath,
        ...(bundledVersion ? { bundledVersion } : {}),
      })),
      replaceAddonDirectory: vi.fn(
        async ({ id }) => ({ id, enabled: true, status: "running" }) as unknown as PluginListItem,
      ),
    };
    return plugins;
  }

  async function bundledRequest(version: string) {
    const bytes = await archiveBytes("amble-design", {
      "paseo-plugin.json": '{"id":"amble-design"}',
      "package.json": JSON.stringify({ version }),
    });
    const request = requestFor(bytes, {
      version,
      url: `${BUNDLED_BASE}amble-design-${version}.zip`,
      checksumsUrl: `${BUNDLED_BASE}SHA256SUMS-amble-design.txt`,
    });
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      return url.endsWith(".zip")
        ? respond(url, bytes)
        : respond(url, `${request.sha256}  amble-design-${version}.zip\n`);
    }) as unknown as typeof fetch;
    return { request, fetcher };
  }

  it("replaces the shipped copy with a newer release and never deletes the shipped copy", async () => {
    const shipped = path.join(bundledRoot, "amble-design");
    await mkdir(shipped, { recursive: true });
    const plugins = bundledPort(shipped, "0.1.0");
    const { request, fetcher } = await bundledRequest("0.2.0");

    await installAddonDownload({ request, plugins, home, fetcher });

    const call = vi.mocked(plugins.replaceAddonDirectory!).mock.calls[0][0];
    expect(path.dirname(call.path)).toBe(path.join(home, "addons"));
    expect(path.basename(call.path)).toMatch(/^amble-design-0\.2\.0-[0-9a-f]{8}$/u);
    expect(await readdir(shipped)).toEqual([]);
  });

  it.each(["0.1.0", "0.0.9", "0.1.0-preview.3"])(
    "refuses %s against a shipped 0.1.0 before downloading",
    async (version) => {
      const plugins = bundledPort(path.join(bundledRoot, "amble-design"), "0.1.0");
      const { request, fetcher } = await bundledRequest(version);
      await expect(installAddonDownload({ request, plugins, home, fetcher })).rejects.toMatchObject(
        {
          code: "ADDON_DOWNLOAD_CURRENT",
        },
      );
      expect(fetcher).not.toHaveBeenCalled();
      expect(plugins.replaceAddonDirectory).not.toHaveBeenCalled();
    },
  );

  it("refuses a bundled-looking folder whose version the host did not vouch for", async () => {
    const plugins = bundledPort(path.join(bundledRoot, "amble-design"));
    const { request, fetcher } = await bundledRequest("0.2.0");
    await expect(installAddonDownload({ request, plugins, home, fetcher })).rejects.toMatchObject({
      code: "ADDON_DOWNLOAD_OTHER_SOURCE",
    });
    expect(plugins.replaceAddonDirectory).not.toHaveBeenCalled();
  });
});

describe("previousReleaseVersion", () => {
  it("reads only this installer's folder names", () => {
    const home = path.resolve("home");
    const at = (name: string) => path.join(home, "addons", name);
    expect(
      previousReleaseVersion(at("amble-teams-0.1.0-preview.6-0a1b2c3d"), home, "amble-teams"),
    ).toBe("0.1.0-preview.6");
    expect(previousReleaseVersion(at("amble-teams-0.1.0-0a1b2c3d"), home, "amble")).toBeNull();
    expect(
      previousReleaseVersion(at("amble-teams-latest-0a1b2c3d"), home, "amble-teams"),
    ).toBeNull();
    expect(
      previousReleaseVersion(
        path.join(home, "elsewhere", "amble-teams-0.1.0-0a1b2c3d"),
        home,
        "amble-teams",
      ),
    ).toBeNull();
  });
});

describe("validateAddonRequest", () => {
  const sha256 = "a".repeat(64);
  const valid: AddonDownloadRequest = {
    id: "amble-design",
    version: "0.1.0",
    url: `${BASE}amble-design-0.1.0.zip`,
    checksumsUrl: `${BASE}SHA256SUMS-extensions.txt`,
    sha256,
  };

  it("accepts the release's own archive with either checksum file", () => {
    expect(() => validateAddonRequest(valid)).not.toThrow();
    expect(() =>
      validateAddonRequest({ ...valid, checksumsUrl: `${BASE}SHA256SUMS-amble-design.txt` }),
    ).not.toThrow();
  });

  it.each([
    ["another host", { url: "https://example.com/amble-design-0.1.0.zip" }],
    [
      "another repository",
      { url: "https://github.com/evil/amble-plugins/releases/download/t/amble-design-0.1.0.zip" },
    ],
    ["a different archive name", { url: `${BASE}other-0.1.0.zip` }],
    ["a query string", { url: `${BASE}amble-design-0.1.0.zip?x=1` }],
    [
      "checksums from another release",
      { checksumsUrl: `${BASE.replace("design-v0.1.0", "other")}SHA256SUMS-extensions.txt` },
    ],
    ["checksums for another add-on", { checksumsUrl: `${BASE}SHA256SUMS-other.txt` }],
    ["a malformed digest", { sha256: "xyz" }],
    ["an unsafe id", { id: "../../etc" }],
  ])("rejects %s", (_label, change) => {
    expect(() => validateAddonRequest({ ...valid, ...change })).toThrow(AddonDownloadError);
  });
});

describe("publishedChecksum", () => {
  const digest = "b".repeat(64);
  it("reads one exact archive entry in text or binary mode", () => {
    expect(publishedChecksum(`${digest}  a.zip\n`, "a.zip")).toBe(digest);
    expect(publishedChecksum(`${digest} *a.zip\r\n`, "a.zip")).toBe(digest);
  });
  it("is undefined when absent or ambiguous", () => {
    expect(publishedChecksum(`${digest}  b.zip\n`, "a.zip")).toBeUndefined();
    expect(
      publishedChecksum(`${digest}  a.zip\n${"c".repeat(64)}  a.zip\n`, "a.zip"),
    ).toBeUndefined();
  });
});

describe("install files", () => {
  const REPOSITORY = "https://github.com/AmbleCode/amble-design";
  const tool = Buffer.from("tool-bytes");
  const file = {
    name: "tool.bin",
    platform: "linux",
    arch: "x64",
    url: `${REPOSITORY}/releases/download/tools-v1/tool.bin`,
    sha256: createHash("sha256").update(tool).digest("hex"),
    bytes: tool.length,
  };
  const target = { platform: "linux", arch: "x64" };
  let home: string;
  beforeEach(async () => {
    home = await createTempDir("addon-files-", { cleanup: "manual" });
  });
  afterEach(async () => {
    await removeTempDir(home);
  });

  async function install(installFiles: unknown[], served: Buffer = tool) {
    const bytes = await archiveBytes("amble-design", {
      "amble-plugin.json": JSON.stringify({ id: "amble-design", installFiles }),
    });
    const request = requestFor(bytes);
    const installed: string[] = [];
    const asked: string[] = [];
    const plugins: AddonPluginPort = {
      inspectDirectory: vi.fn(async () => ({ id: "amble-design" })),
      installDirectory: vi.fn(async ({ path: directory }) => {
        installed.push(await readFile(path.join(directory, "installed-files", "tool.bin"), "utf8"));
        return { id: "amble-design" } as unknown as PluginListItem;
      }),
    };
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      asked.push(url);
      if (url === file.url) return respond(url, served);
      return url.endsWith(".zip")
        ? respond(url, bytes)
        : respond(url, `${request.sha256}  amble-design-0.1.0.zip\n`);
    }) as unknown as typeof fetch;
    const result = installAddonDownload({ request, plugins, home, fetcher, target });
    return { result, installed, asked, plugins };
  }

  it("are in place before the plugin is registered, for this computer only", async () => {
    const other = { ...file, platform: "win32", url: `${REPOSITORY}/releases/download/t/win.bin` };
    const { result, installed, asked } = await install([other, file]);
    await result;
    expect(installed).toEqual(["tool-bytes"]);
    expect(asked).not.toContain(other.url);
  });

  it.each([
    ["a wrong digest", [file], Buffer.from("tool-bytez"), "ADDON_DOWNLOAD_CHECKSUM"],
    ["a wrong size", [file], Buffer.from("longer tool bytes"), "ADDON_DOWNLOAD_UNAVAILABLE"],
    [
      "another repository",
      [{ ...file, url: "https://github.com/someone/else/releases/download/v1/tool.bin" }],
      tool,
      "ADDON_DOWNLOAD_PACKAGE",
    ],
    [
      "a climbing url",
      [{ ...file, url: `${REPOSITORY}/releases/download/../../x` }],
      tool,
      "ADDON_DOWNLOAD_PACKAGE",
    ],
    ["a path as a name", [{ ...file, name: "../tool.bin" }], tool, "ADDON_DOWNLOAD_PACKAGE"],
    ["the same name twice", [file, file], tool, "ADDON_DOWNLOAD_PACKAGE"],
  ])("install nothing with %s", async (_name, declared, served, code) => {
    const { result, plugins } = await install(declared, served);
    await expect(result).rejects.toMatchObject({ code });
    expect(plugins.installDirectory).not.toHaveBeenCalled();
    const left = await readdir(path.join(home, "addons"));
    expect(left).toEqual([".downloads"]);
  });
});
