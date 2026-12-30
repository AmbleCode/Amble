import { describe, expect, test } from "vitest";
import { builtExtensions } from "../extensions/built-catalog";
import {
  mergeAddonCatalog,
  mergeAddonDownloads,
  parsePublicAddons,
} from "../extensions/public-addons";
import type { ExtensionDownloads } from "../extensions/release-downloads";
import { COMPLIMENTARY_PLUGIN_IDS, decideAddonDownloads } from "./download-plan";

const BASE = "https://github.com/AmbleCode/amble-releases/releases/download/";
const download = (id: string, version: string) => ({
  url: `${BASE}${id}-v${version}/${id}-${version}.zip`,
  checksums: `${BASE}${id}-v${version}/SHA256SUMS-${id}.txt`,
  sha256: "a".repeat(64),
});
const released: ExtensionDownloads = {
  "amble-design": download("amble-design", "0.1.0"),
  "video-editor": download("video-editor", "0.1.0"),
};
const both = { "amble-design": true, "video-editor": true };
const actions = (decisions: ReturnType<typeof decideAddonDownloads>) =>
  Object.fromEntries(decisions.map((decision) => [decision.id, decision.action]));

describe("first-run add-on downloads", () => {
  test("offers Amble Design and Video Editor, both catalogued and downloadable", () => {
    for (const id of COMPLIMENTARY_PLUGIN_IDS) {
      const entry = builtExtensions.find((candidate) => candidate.id === id);
      expect(entry?.status).toBe("source");
      expect(entry?.releaseTag).toBeTruthy();
    }
  });

  test("installs every chosen add-on this computer lacks, from its verified download", () => {
    const decisions = decideAddonDownloads({
      chosen: both,
      installedIds: new Set(),
      catalog: builtExtensions,
      downloads: released,
    });
    expect(actions(decisions)).toEqual({ "amble-design": "install", "video-editor": "install" });
    const design = decisions.find((decision) => decision.id === "amble-design");
    expect(design?.action === "install" && design.download).toEqual(released["amble-design"]);
  });

  test("skips an add-on turned off, and never touches one already installed", () => {
    expect(
      actions(
        decideAddonDownloads({
          chosen: { "amble-design": false, "video-editor": true },
          installedIds: new Set(["video-editor"]),
          catalog: builtExtensions,
          downloads: released,
        }),
      ),
    ).toEqual({ "amble-design": "skip", "video-editor": "installed" });
  });

  test("reports a chosen add-on without a published download instead of guessing one", () => {
    expect(
      actions(
        decideAddonDownloads({
          chosen: both,
          installedIds: new Set(),
          catalog: builtExtensions,
          downloads: { "amble-design": released["amble-design"] },
        }),
      ),
    ).toEqual({ "amble-design": "install", "video-editor": "unavailable" });
    expect(
      actions(
        decideAddonDownloads({
          chosen: both,
          installedIds: new Set(),
          catalog: builtExtensions.map((entry) =>
            entry.id === "video-editor" ? { ...entry, status: "held" as const } : entry,
          ),
          downloads: released,
        }),
      ),
    ).toEqual({ "amble-design": "install", "video-editor": "unavailable" });
  });

  test("installs the feed's newer accepted release when the feed offers one", () => {
    const newer = download("video-editor", "99.0.0");
    const feed = parsePublicAddons({
      schemaVersion: 1,
      revision: 7,
      addons: [
        {
          id: "video-editor",
          category: "addon",
          name: "Video editor",
          version: "99.0.0",
          license: "MIT",
          summary: "Edit footage in a workspace panel.",
          reason: "Downloaded on demand from Settings > Plugins.",
          requirements: ["Requires a current Amble."],
          setup: ["Install from Settings > Plugins."],
          artifact: { ...newer, size: 4096 },
        },
      ],
    }).addons;
    const decisions = decideAddonDownloads({
      chosen: both,
      installedIds: new Set(),
      catalog: mergeAddonCatalog(builtExtensions, feed),
      downloads: mergeAddonDownloads(feed, released, builtExtensions),
    });
    const video = decisions.find((decision) => decision.id === "video-editor");
    expect(video?.action).toBe("install");
    if (video?.action !== "install") return;
    expect(video.entry.version).toBe("99.0.0");
    expect(video.download.url).toBe(newer.url);
  });
});
