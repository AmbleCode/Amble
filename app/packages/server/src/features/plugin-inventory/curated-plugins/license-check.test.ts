import { mkdtemp, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { curatedPluginListings, getCuratedRelease, setLicenseExclusions } from "./index.js";
import {
  classifyLicenseText,
  loadSavedLicenseCheck,
  runFirstBootLicenseCheck,
} from "./license-check.js";

const logger = { info: vi.fn(), warn: vi.fn() };
const MIT = "MIT License\n\nPermission is hereby granted, free of charge, to any person";
const GPL = "GNU GENERAL PUBLIC LICENSE Version 3";

afterEach(() => setLicenseExclusions([]));

async function withHome<T>(run: (home: string) => Promise<T>): Promise<T> {
  const home = await mkdtemp(path.join(tmpdir(), "license-check-"));
  try {
    return await run(home);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

describe("license text classification", () => {
  it("recognises MIT and Apache-2.0 text and nothing else", () => {
    expect(classifyLicenseText(MIT)).toBe("permissive");
    expect(classifyLicenseText("Apache License\n Version 2.0, January 2004")).toBe("permissive");
    expect(classifyLicenseText(GPL)).toBe("other");
  });
});

describe("first boot license check", () => {
  it("hides a plugin whose license text is another license, and runs only once", async () => {
    await withHome(async (home) => {
      const target = curatedPluginListings().find(
        (plugin) =>
          plugin.id.includes("/") &&
          plugin.repository.url.includes("github.com") &&
          plugin.id !== "amble/video-editor",
      );
      expect(target).toBeDefined();
      const fetcher = vi.fn(async (url: string | URL | Request) => {
        const text = String(url).includes("jegork") ? GPL : MIT;
        return new Response(text, { status: 200 });
      }) as unknown as typeof fetch;
      const first = await runFirstBootLicenseCheck({ home, logger, fetcher });
      expect(first?.verdicts["jegork/ado"]).toBe("other");
      expect(curatedPluginListings().some((plugin) => plugin.id === "jegork/ado")).toBe(false);
      const calls = (fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls.length;
      setLicenseExclusions([]);
      const second = await runFirstBootLicenseCheck({ home, logger, fetcher });
      expect(second?.checkedAt).toBe(first?.checkedAt);
      expect((fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls);
      expect(curatedPluginListings().some((plugin) => plugin.id === "jegork/ado")).toBe(false);
      expect(
        JSON.parse(await readFile(path.join(home, "plugins", "plugin-license-check.json"), "utf8"))
          .verdicts["jegork/ado"],
      ).toBe("other");
    });
  });

  it("changes nothing and retries next boot when no license text is reachable", async () => {
    await withHome(async (home) => {
      const before = curatedPluginListings().length;
      const offline = vi.fn(async () => {
        throw new Error("offline");
      }) as unknown as typeof fetch;
      expect(await runFirstBootLicenseCheck({ home, logger, fetcher: offline })).toBeNull();
      expect(curatedPluginListings().length).toBe(before);
      expect(await loadSavedLicenseCheck(home)).toBeNull();
    });
  });
});

describe("Amble-released packages", () => {
  it("keeps the server catalog identical to the app's built catalog", () => {
    const here = readFileSync(path.join(__dirname, "built-addons.json"), "utf8");
    const app = readFileSync(
      path.join(
        __dirname,
        "../../../../../app/src/features/plugin-inventory/extensions/built-catalog.json",
      ),
      "utf8",
    );
    expect(JSON.parse(here)).toEqual(JSON.parse(app));
  });

  it("lists released packages with a release install and leaves out non-permissive ones", () => {
    const ids = curatedPluginListings().map((plugin) => plugin.id);
    expect(ids).toContain("amble/amble-teams");
    expect(ids).not.toContain("amble/research-marimo");
    expect(getCuratedRelease("amble/amble-teams")).toMatchObject({ id: "amble-teams" });
    expect(getCuratedRelease("jegork/ado")).toBeNull();
  });

  it("lists a plugin with its own repository once, installing from Git", () => {
    const listings = curatedPluginListings();
    for (const id of ["amble/amble-design", "amble/video-editor"]) {
      expect(listings.filter((plugin) => plugin.id === id)).toMatchObject([
        { artifact: { kind: "git" } },
      ]);
      expect(getCuratedRelease(id)).toBeNull();
    }
  });
});
