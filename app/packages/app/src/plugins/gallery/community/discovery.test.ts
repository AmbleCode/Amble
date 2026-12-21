import { describe, expect, it } from "vitest";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import {
  CommunityLimitError,
  discoverCommunityPlugins,
  installedFromRepository,
} from "./discovery";

const SHA = "a".repeat(40);

function repo(name: string, extra: object = {}) {
  return {
    full_name: name,
    html_url: `https://github.com/${name}`,
    default_branch: "main",
    description: "From GitHub",
    archived: false,
    fork: false,
    owner: { login: name.split("/")[0] },
    license: { spdx_id: "MIT" },
    ...extra,
  };
}

function github(items: unknown[], manifests: Record<string, unknown>) {
  return async (url: string) => {
    if (url.includes("/search/repositories")) return Response.json({ items });
    if (url.includes("/commits/")) return new Response(`${SHA}\n`);
    const name = url.split("raw.githubusercontent.com/")[1]!.split(`/${SHA}/`)[0]!;
    return name in manifests
      ? Response.json(manifests[name])
      : new Response("missing", { status: 404 });
  };
}

describe("community plugins", () => {
  it("lists tagged repositories with a manifest, pinned to a commit", async () => {
    const found = await discoverCommunityPlugins(
      github([repo("ann/notes"), repo("AmbleCode/clock", { license: null })], {
        "ann/notes": { id: "notes", name: "Notes", icon: "assets/icon.png" },
        "AmbleCode/clock": { id: "clock", icon: "../outside.png" },
      }),
    );
    expect(found).toEqual([
      expect.objectContaining({
        repository: "ann/notes",
        name: "Notes",
        license: "MIT",
        icon: `https://raw.githubusercontent.com/ann/notes/${SHA}/assets/icon.png`,
        commit: SHA,
        official: false,
        description: "From GitHub",
      }),
      expect.objectContaining({
        name: "clock",
        icon: undefined,
        license: undefined,
        official: true,
      }),
    ]);
  });

  it("skips forks, archives, other licences and repositories without a manifest", async () => {
    const manifest = { id: "x" };
    const found = await discoverCommunityPlugins(
      github(
        [
          repo("a/fork", { fork: true }),
          repo("a/old", { archived: true }),
          repo("a/gpl", { license: { spdx_id: "GPL-3.0" } }),
          repo("a/empty"),
          repo("a/bad-id"),
        ],
        { "a/fork": manifest, "a/old": manifest, "a/gpl": manifest, "a/bad-id": { id: "../x" } },
      ),
    );
    expect(found).toEqual([]);
  });

  it("reports GitHub's rate limit instead of an empty list", async () => {
    await expect(
      discoverCommunityPlugins(async () => new Response("", { status: 403 })),
    ).rejects.toBeInstanceOf(CommunityLimitError);
  });

  it("matches an installed plugin by its repository", () => {
    const plugin = {
      id: "notes",
      installation: {
        identity: { kind: "git", remote: "https://github.com/Ann/Notes.git", pluginPath: "" },
      },
    } as unknown as PluginListItem;
    expect(installedFromRepository([plugin], "ann/notes")).toBe(plugin);
    expect(installedFromRepository([plugin], "nn/notes")).toBeUndefined();
  });
});
