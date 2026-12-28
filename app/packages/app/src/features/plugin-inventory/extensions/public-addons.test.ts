import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import { builtExtensions } from "./built-catalog";
import {
  acceptFeedUpdate,
  loadPublicAddons,
  mergeAddonCatalog,
  mergeAddonDownloads,
  parsePublicAddons,
  PUBLIC_ADDONS_URL,
} from "./public-addons";

const entry = {
  id: "amble-design",
  category: "addon",
  name: "Amble Design",
  version: "0.1.0",
  license: "MIT",
  summary: "Turn a brief into an editable HTML design.",
  reason: "Optional and not bundled.",
  requirements: ["Requires Amble >=0.1.9 <0.3.0."],
  setup: ["Install from Settings > Add-ons."],
  agentOperations: [
    { method: "list_design_artifacts", title: "List designs", description: "Read the project." },
  ],
  artifact: {
    url: "https://github.com/AmbleCode/amble-releases/releases/download/amble-design-v0.1.0/amble-design-0.1.0.zip",
    checksums:
      "https://github.com/AmbleCode/amble-releases/releases/download/amble-design-v0.1.0/SHA256SUMS-amble-design.txt",
    sha256: "a".repeat(64),
    size: 4096,
  },
};

function feed(addons = [entry], revision = 1) {
  return { schemaVersion: 1, revision, addons };
}

describe("public add-on feed", () => {
  test("retains local demo metadata without fetching its media", () => {
    const demo = {
      title: "Design",
      summary: "Real UI",
      steps: [],
      images: [{ src: "amble-design/panel.png", alt: "Design panel", caption: "Gallery" }],
      agentUses: [],
    };
    const input = { ...feed(), addons: [{ ...entry, demo }] };
    expect(parsePublicAddons(input).addons[0].entry.demo).toEqual(demo);
    expect(() =>
      parsePublicAddons({
        ...input,
        addons: [
          {
            ...entry,
            demo: { ...demo, images: [{ ...demo.images[0], src: "https://example.com/x.png" }] },
          },
        ],
      }),
    ).toThrow();
  });
  test("parses an entry into catalog metadata and a download", () => {
    const parsed = parsePublicAddons(feed());
    expect(parsed.revision).toBe(1);
    expect(parsed.addons).toHaveLength(1);
    expect(parsed.addons[0].entry).toMatchObject({
      id: "amble-design",
      category: "addon",
      status: "source",
      agentOperations: [{ method: "list_design_artifacts" }],
    });
    expect(parsed.addons[0].download.sha256).toBe("a".repeat(64));
  });

  test("rejects an artifact outside the official release host", () => {
    expect(() =>
      parsePublicAddons(
        feed([{ ...entry, artifact: { ...entry.artifact, url: "https://evil.example/x.zip" } }]),
      ),
    ).toThrow();
    expect(() =>
      parsePublicAddons(
        feed([{ ...entry, artifact: { ...entry.artifact, checksums: "http://evil.example/s" } }]),
      ),
    ).toThrow();
  });

  test("rejects duplicate ids, unknown fields and bad sizes", () => {
    expect(() => parsePublicAddons(feed([entry, entry]))).toThrow();
    expect(() => parsePublicAddons({ ...feed(), extra: true })).toThrow();
    expect(() =>
      parsePublicAddons(feed([{ ...entry, artifact: { ...entry.artifact, size: 0 } }])),
    ).toThrow();
  });

  test("bundled entries win over a feed entry with the same id", () => {
    const parsed = parsePublicAddons(feed([{ ...entry, id: "sample-addon" }]));
    const merged = mergeAddonCatalog(builtExtensions, parsed.addons);
    expect(merged[merged.length - 1].id).toBe("sample-addon");
    expect(merged).toHaveLength(builtExtensions.length + 1);

    const collision = parsePublicAddons(feed());
    expect(
      mergeAddonCatalog(builtExtensions, collision.addons).filter(
        (candidate) => candidate.id === "amble-design",
      ),
    ).toHaveLength(1);
  });

  test("bundled release downloads win over feed downloads", () => {
    const parsed = parsePublicAddons(feed());
    const merged = mergeAddonDownloads(parsed.addons, {
      "amble-design": { url: "release", sha256: "b".repeat(64), checksums: "release" },
    });
    expect(merged["amble-design"].url).toBe("release");
  });

  test("the publication candidate matches the feed contract", async () => {
    const file = new URL("../../../../../../../docs/addons/addons.candidate.json", import.meta.url);
    const parsed = parsePublicAddons(JSON.parse(await readFile(file, "utf8")));
    expect(parsed.addons[0].entry.id).toBe("amble-design");
    expect(parsed.addons[0].download.sha256).toMatch(/^[a-f0-9]{64}$/u);
  });

  test("reads a bounded JSON response from the fixed URL", async () => {
    const body = JSON.stringify(feed());
    const seen: string[] = [];
    const parsed = await loadPublicAddons(new AbortController().signal, async (url) => {
      seen.push(url);
      return new Response(body, {
        status: 200,
        headers: { "content-type": "application/json", "content-length": String(body.length) },
      });
    });
    expect(seen).toEqual([PUBLIC_ADDONS_URL]);
    expect(parsed.addons[0].entry.id).toBe("amble-design");
  });

  test("rejects a missing, HTML or oversized response", async () => {
    await expect(
      loadPublicAddons(
        new AbortController().signal,
        async () => new Response("no", { status: 404 }),
      ),
    ).rejects.toThrow(/PUBLIC_ADDONS_UNAVAILABLE/u);
    await expect(
      loadPublicAddons(
        new AbortController().signal,
        async () =>
          new Response("<html>", { status: 200, headers: { "content-type": "text/html" } }),
      ),
    ).rejects.toThrow(/PUBLIC_ADDONS_UNAVAILABLE/u);
    await expect(
      loadPublicAddons(
        new AbortController().signal,
        async () =>
          new Response("{}", {
            status: 200,
            headers: { "content-type": "application/json", "content-length": "999999999" },
          }),
      ),
    ).rejects.toThrow(/PUBLIC_ADDONS_UNAVAILABLE/u);
  });
});

describe("updates to a bundled plugin", () => {
  const bundled = builtExtensions.find((candidate) => candidate.id === "amble-design")!;
  const NEW_BASE =
    "https://github.com/AmbleCode/amble-releases/releases/download/amble-design-v99.2.2/";
  const newer = {
    ...entry,
    version: "99.2.2",
    name: "Amble Design 2",
    artifact: {
      ...entry.artifact,
      url: `${NEW_BASE}amble-design-99.2.2.zip`,
      checksums: `${NEW_BASE}SHA256SUMS-amble-design.txt`,
      sha256: "c".repeat(64),
    },
  };
  const parse = (addon: unknown) => parsePublicAddons(feed([addon as typeof entry])).addons;

  test("a strictly newer official release replaces the bundled version and its download", () => {
    const addons = parse(newer);
    const merged = mergeAddonCatalog(builtExtensions, addons);
    const design = merged.filter((candidate) => candidate.id === "amble-design");
    expect(design).toHaveLength(1);
    expect(design[0].version).toBe("99.2.2");
    expect(design[0].name).toBe("Amble Design 2");
    expect(design[0].releaseTag).toBe("amble-design-v99.2.2");
    // What the feed does not carry stays as bundled.
    expect(design[0].overview).toEqual(bundled.overview);
    expect(design[0].credits).toEqual(bundled.credits);
    expect(design[0].directory).toBe(bundled.directory);
    expect(merged).toHaveLength(builtExtensions.length);

    const downloads = mergeAddonDownloads(
      addons,
      { "amble-design": { url: "release", sha256: "b".repeat(64), checksums: "release" } },
      builtExtensions,
    );
    expect(downloads["amble-design"].url).toBe(`${NEW_BASE}amble-design-99.2.2.zip`);
  });

  test("orders prereleases before the release they precede", () => {
    const preview = parse({
      ...newer,
      version: `${bundled.version}-preview.9`,
      artifact: {
        ...newer.artifact,
        url: `${NEW_BASE}amble-design-${bundled.version}-preview.9.zip`,
      },
    });
    expect(acceptFeedUpdate(bundled, preview[0])).toBe(false);
    const patch = parse({
      ...newer,
      version: "99.2.2-preview.1",
      artifact: { ...newer.artifact, url: `${NEW_BASE}amble-design-99.2.2-preview.1.zip` },
    });
    expect(acceptFeedUpdate(bundled, patch[0])).toBe(true);
  });

  test.each([
    ["an equal version", { version: bundled.version, artifact: entry.artifact }],
    [
      "an older version",
      {
        version: "0.0.9",
        artifact: { ...newer.artifact, url: `${NEW_BASE}amble-design-0.0.9.zip` },
      },
    ],
    ["another licence", { license: "GPL-3.0" }],
    ["a different category", { category: "plugin" }],
    [
      "an archive named for another plugin",
      { artifact: { ...newer.artifact, url: `${NEW_BASE}amble-other-0.2.0.zip` } },
    ],
    [
      "an archive for another version",
      { artifact: { ...newer.artifact, url: `${NEW_BASE}amble-design-0.3.0.zip` } },
    ],
    [
      "an extra path segment",
      {
        artifact: {
          ...newer.artifact,
          url: `${NEW_BASE}nested/amble-design-0.2.0.zip`,
          checksums: `${NEW_BASE}nested/SHA256SUMS-amble-design.txt`,
        },
      },
    ],
    [
      "a checksum file from another release",
      {
        artifact: {
          ...newer.artifact,
          checksums:
            "https://github.com/AmbleCode/amble-releases/releases/download/v0.2.3/SHA256SUMS-amble-design.txt",
        },
      },
    ],
    [
      "another plugin's checksum file",
      { artifact: { ...newer.artifact, checksums: `${NEW_BASE}SHA256SUMS-amble-other.txt` } },
    ],
  ])("ignores %s and keeps the bundled entry", (_name, change) => {
    const addons = parse({ ...newer, ...change });
    const merged = mergeAddonCatalog(builtExtensions, addons);
    expect(merged.find((candidate) => candidate.id === "amble-design")).toEqual(bundled);
    expect(acceptFeedUpdate(bundled, addons[0])).toBe(false);
    const downloads = mergeAddonDownloads(
      addons,
      { "amble-design": { url: "release", sha256: "b".repeat(64), checksums: "release" } },
      builtExtensions,
    );
    expect(downloads["amble-design"].url).toBe("release");
  });

  test("never updates a held plugin or a different plugin", () => {
    const [addon] = parse(newer);
    expect(acceptFeedUpdate({ ...bundled, status: "held" }, addon)).toBe(false);
    expect(acceptFeedUpdate({ ...bundled, id: "video-editor" }, addon)).toBe(false);
  });
});
