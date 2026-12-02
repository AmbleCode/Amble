import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import { builtExtensions } from "./built-catalog";
import {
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
