import { describe, expect, test } from "vitest";
import { builtExtensions } from "./built-catalog";
import { reinstallTargets } from "./reinstall-offers";

const download = (id: string) => ({
  url: `https://github.com/AmbleCode/amble-releases/releases/download/${id}-v0.1.0/${id}-0.1.0.zip`,
  checksums: `https://github.com/AmbleCode/amble-releases/releases/download/${id}-v0.1.0/SHA256SUMS-${id}.txt`,
  sha256: "a".repeat(64),
});

describe("reinstall offers for add-ons the installer no longer carries", () => {
  test("offers each one with a verified download, in the host's order", () => {
    const targets = reinstallTargets(["video-editor", "amble-design"], builtExtensions, {
      "amble-design": download("amble-design"),
      "video-editor": download("video-editor"),
    });
    expect(targets.map((target) => target.entry.id)).toEqual(["video-editor", "amble-design"]);
    expect(targets[0]?.download).toEqual(download("video-editor"));
  });

  test("leaves out an unknown, held or undownloadable offer", () => {
    const video = builtExtensions.find((entry) => entry.id === "video-editor")!;
    const held = [
      ...builtExtensions.filter((entry) => entry !== video),
      Object.assign(structuredClone(video), { status: "held" as const }),
    ];
    expect(
      reinstallTargets(["amble-design", "video-editor", "unknown"], held, {
        "video-editor": download("video-editor"),
        unknown: download("unknown"),
      }),
    ).toEqual([]);
  });
});
