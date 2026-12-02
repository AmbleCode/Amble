import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import {
  AddonDownloadError,
  installAddonDownload,
  publishedChecksum,
  validateAddonRequest,
  type AddonDownloadRequest,
  type AddonPluginPort,
} from "./index.js";

const BASE = "https://github.com/AmbleCode/amble-releases/releases/download/design-v0.1.0/";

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
    home = await mkdtemp(path.join(tmpdir(), "addon-download-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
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
      { url: "https://github.com/evil/amble-releases/releases/download/t/amble-design-0.1.0.zip" },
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
