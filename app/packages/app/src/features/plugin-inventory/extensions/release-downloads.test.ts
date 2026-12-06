import { expect, test, vi } from "vitest";
import { builtExtensions } from "./built-catalog";
import {
  EXTENSION_RELEASE_URL,
  extensionReleaseTagUrl,
  loadReleaseDownloads,
  parseReleaseDownloads,
  parseTaggedReleaseDownload,
} from "./release-downloads";

const base = "https://github.com/AmbleCode/amble-releases/releases/download/v0.1.8/";
const craft = builtExtensions.find((entry) => entry.id === "craft-anything")!;
const craftTag = craft.releaseTag!;
const craftBase = `https://github.com/AmbleCode/amble-releases/releases/download/${craftTag}/`;
const craftName = `${craft.id}-${craft.version}.zip`;
const videoEditor = builtExtensions.find((entry) => entry.id === "video-editor")!;
const videoEditorTag = videoEditor.releaseTag!;
const videoEditorBase = `https://github.com/AmbleCode/amble-releases/releases/download/${videoEditorTag}/`;
const videoEditorName = `${videoEditor.id}-${videoEditor.version}.zip`;

// A held product publishes no download, so release discovery skips it.
const taggedExtensions = builtExtensions.filter(
  (entry) => entry.releaseTag && entry.status !== "held",
);

function release(includeTagged = true) {
  const names = [
    "SHA256SUMS-extensions.txt",
    "amble-extensions.json",
    ...builtExtensions
      .filter((entry) => entry.status !== "held" && (includeTagged || !entry.releaseTag))
      .map((entry) => `${entry.id}-${entry.version}.zip`),
  ];
  return {
    tag_name: "v0.1.8",
    draft: false,
    prerelease: false,
    assets: names.map((name) => ({
      name,
      browser_download_url: base + name,
      size: 200,
      digest: "sha256:" + "a".repeat(64),
    })),
  };
}

function packageRelease(entry: typeof craft) {
  const tag = entry.releaseTag!;
  const downloadBase = `https://github.com/AmbleCode/amble-releases/releases/download/${tag}/`;
  const archive = `${entry.id}-${entry.version}.zip`;
  return {
    tag_name: tag,
    draft: false,
    prerelease: false,
    assets: [
      `INSTALL-${entry.id}.txt`,
      archive,
      `${archive}.receipt.json`,
      `SHA256SUMS-${entry.id}.txt`,
    ].map((name) => ({
      name,
      browser_download_url: downloadBase + name,
      size: 200,
      digest: "sha256:" + "b".repeat(64),
    })),
  };
}

function taggedRelease() {
  return packageRelease(craft);
}

function releaseFor(url: string, latest: () => unknown = () => release(false)) {
  if (url === EXTENSION_RELEASE_URL) return latest();
  const entry = taggedExtensions.find(
    (candidate) => extensionReleaseTagUrl(candidate.releaseTag!) === url,
  );
  if (!entry) throw new Error(`Unexpected release URL: ${url}`);
  return packageRelease(entry);
}

test("exact published versions expose downloads and checksum links", () => {
  const downloads = parseReleaseDownloads(release());
  // Every catalogued package; a held one would be skipped.
  expect(Object.keys(downloads)).toHaveLength(
    builtExtensions.filter((entry) => entry.status !== "held").length,
  );
  expect(downloads).toHaveProperty("amble-teams");
  expect(downloads).toHaveProperty("video-editor");
  const terminalAppearance = builtExtensions.find((entry) => entry.id === "terminal-appearance");
  expect(downloads["terminal-appearance"]).toEqual({
    url: base + `terminal-appearance-${terminalAppearance?.version}.zip`,
    sha256: "a".repeat(64),
    checksums: base + "SHA256SUMS-extensions.txt",
  });
});

test("older releases and mismatched package versions do not invent downloads", () => {
  expect(parseReleaseDownloads({ ...release(), assets: [] })).toEqual({});
  const value = release();
  value.assets = value.assets.filter((asset) => !asset.name.startsWith("amble-teams-"));
  expect(parseReleaseDownloads(value)).not.toHaveProperty("amble-teams");
});

test("a standalone package release as the newest release supplies no Amble extension set", () => {
  expect(parseReleaseDownloads(taggedRelease())).toEqual({});
});

test.each(["draft", "prerelease"])("%s releases are rejected", (key) => {
  expect(() => parseReleaseDownloads({ ...release(), [key]: true })).toThrow(
    "MARKETPLACE_CATALOG_INVALID",
  );
});

test("every exact package release supplies its own ZIP and checksum file", () => {
  for (const entry of taggedExtensions) {
    const tag = entry.releaseTag!;
    const downloadBase = `https://github.com/AmbleCode/amble-releases/releases/download/${tag}/`;
    const archive = `${entry.id}-${entry.version}.zip`;
    expect(parseTaggedReleaseDownload(packageRelease(entry), tag)).toEqual({
      [entry.id]: {
        url: downloadBase + archive,
        sha256: "b".repeat(64),
        checksums: downloadBase + `SHA256SUMS-${entry.id}.txt`,
      },
    });
  }
});

test("a package release only supplies the version and tag it actually published", () => {
  expect(() => parseTaggedReleaseDownload(taggedRelease(), "v0.1.8")).toThrow(
    "MARKETPLACE_CATALOG_INVALID",
  );
  const mismatched = taggedRelease();
  mismatched.assets[1].name = "craft-anything-9.9.9.zip";
  expect(parseTaggedReleaseDownload(mismatched, craftTag)).toEqual({});
  const unverifiable = taggedRelease();
  unverifiable.assets = unverifiable.assets.filter(
    (asset) => asset.name !== "SHA256SUMS-craft-anything.txt",
  );
  expect(parseTaggedReleaseDownload(unverifiable, craftTag)).toEqual({});
});

test("duplicate names, foreign URLs, missing hashes and invalid sizes are rejected", () => {
  for (const change of [
    { browser_download_url: "https://example.com/plugin.zip" },
    { digest: "sha256:invalid" },
    { size: 0 },
    { size: 100 * 1024 * 1024 },
  ]) {
    const value = release();
    Object.assign(value.assets[2], change);
    expect(() => parseReleaseDownloads(value)).toThrow("MARKETPLACE_CATALOG_INVALID");
  }
  const duplicate = release();
  duplicate.assets.push(duplicate.assets[2]);
  expect(() => parseReleaseDownloads(duplicate)).toThrow("MARKETPLACE_CATALOG_INVALID");
});

test("an unsafe release tag cannot build a download URL", () => {
  expect(() => extensionReleaseTagUrl("../../../evil")).toThrow("MARKETPLACE_CATALOG_INVALID");
  expect(extensionReleaseTagUrl(craftTag)).toBe(
    `https://api.github.com/repos/AmbleCode/amble-releases/releases/tags/${craftTag}`,
  );
});

test("release discovery sends anonymous requests to the fixed public endpoints", async () => {
  const fetcher = vi.fn(
    async (url: string) =>
      new Response(JSON.stringify(releaseFor(url)), {
        headers: { "content-type": "application/json" },
      }),
  );
  const downloads = await loadReleaseDownloads(new AbortController().signal, fetcher);
  expect(Object.keys(downloads)).toHaveLength(taggedExtensions.length);
  expect(downloads).toHaveProperty("amble-teams");
  expect(downloads).toHaveProperty("amble-teams");
  expect(downloads["craft-anything"]).toMatchObject({ url: craftBase + craftName });
  expect(downloads["video-editor"]).toMatchObject({
    url: videoEditorBase + videoEditorName,
    checksums: videoEditorBase + "SHA256SUMS-video-editor.txt",
  });
  expect(fetcher).toHaveBeenCalledWith(
    EXTENSION_RELEASE_URL,
    expect.objectContaining({
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      method: "GET",
    }),
  );
  expect(fetcher).toHaveBeenCalledWith(
    extensionReleaseTagUrl(craftTag),
    expect.objectContaining({ credentials: "omit", redirect: "error", method: "GET" }),
  );
  expect(fetcher).toHaveBeenCalledWith(
    extensionReleaseTagUrl(videoEditorTag),
    expect.objectContaining({ credentials: "omit", redirect: "error", method: "GET" }),
  );
  expect(fetcher.mock.calls[0]).toHaveLength(2);
});

test("a package-only newest release still resolves its own tagged packages", async () => {
  const fetcher = vi.fn(
    async (url: string) =>
      new Response(JSON.stringify(releaseFor(url, taggedRelease)), {
        headers: { "content-type": "application/json" },
      }),
  );
  const downloads = await loadReleaseDownloads(new AbortController().signal, fetcher);
  expect(Object.keys(downloads).sort()).toEqual(taggedExtensions.map((entry) => entry.id).sort());
  expect(downloads["craft-anything"]).toMatchObject({ url: craftBase + craftName });
  expect(downloads["video-editor"]).toMatchObject({
    url: videoEditorBase + videoEditorName,
    checksums: videoEditorBase + "SHA256SUMS-video-editor.txt",
  });
});

test("redirects, unexpected MIME types and oversized bodies are rejected", async () => {
  const redirected = new Response("{}");
  Object.defineProperty(redirected, "redirected", { value: true });
  const wrongOrigin = new Response("{}", { headers: { "content-type": "application/json" } });
  Object.defineProperty(wrongOrigin, "url", { value: "https://example.com/" });
  for (const response of [
    redirected,
    wrongOrigin,
    new Response("{}", { headers: { "content-type": "text/html" } }),
    new Response("{}", {
      headers: { "content-type": "application/json", "content-length": "9999999" },
    }),
    new Response("x".repeat(256 * 1024 + 1), { headers: { "content-type": "application/json" } }),
  ]) {
    await expect(
      loadReleaseDownloads(new AbortController().signal, async () => response),
    ).rejects.toThrow();
  }
});

test("abort propagates to the pending public request", async () => {
  const lifetime = new AbortController();
  const fetcher = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      }),
  );
  const pending = loadReleaseDownloads(lifetime.signal, fetcher);
  lifetime.abort();
  await expect(pending).rejects.toThrow("aborted");
  expect(fetcher.mock.calls[0][1].signal!.aborted).toBe(true);
});

const json = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });

test("one missing package release only drops that entry and reports it", async () => {
  const broken = taggedExtensions[0];
  const fetcher = vi.fn(async (url: string) =>
    url === extensionReleaseTagUrl(broken.releaseTag!)
      ? new Response("{}", { status: 404, headers: { "content-type": "application/json" } })
      : json(releaseFor(url, taggedRelease)),
  );
  const missing: string[] = [];
  const downloads = await loadReleaseDownloads(new AbortController().signal, fetcher, (id) =>
    missing.push(id),
  );
  expect(missing).toEqual([broken.id]);
  expect(downloads).not.toHaveProperty(broken.id);
  expect(downloads["craft-anything"]).toMatchObject({ url: craftBase + craftName });
  expect(downloads["video-editor"]).toBeDefined();
});

test("a rejected newest release does not hide tagged packages that resolve", async () => {
  const fetcher = vi.fn(async (url: string) =>
    url === EXTENSION_RELEASE_URL
      ? new Response("{}", { status: 500 })
      : json(releaseFor(url, taggedRelease)),
  );
  const downloads = await loadReleaseDownloads(new AbortController().signal, fetcher);
  expect(downloads["craft-anything"]).toBeDefined();
});

test("the check fails as a whole only when every lookup failed", async () => {
  const notFound = vi.fn(async () => new Response("{}", { status: 404 }));
  await expect(loadReleaseDownloads(new AbortController().signal, notFound)).rejects.toThrow(
    "MARKETPLACE_CATALOG_UNAVAILABLE",
  );
  expect(notFound.mock.calls.length).toBeGreaterThan(1);
  const offline = vi.fn(async () => {
    throw new TypeError("Failed to fetch");
  });
  await expect(loadReleaseDownloads(new AbortController().signal, offline)).rejects.toThrow(
    "Failed to fetch",
  );
});
