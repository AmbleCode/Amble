import { expect, test } from "vitest";
import { PluginCategorySchema } from "@getpaseo/protocol/messages";
import { builtExtensions, filterBuiltExtensions } from "./built-catalog";

test("every built product stays discoverable without host compatibility or registry data", () => {
  expect(filterBuiltExtensions("", "all").map((entry) => entry.id)).toEqual([
    "amble-teams",
    "terminal-appearance",
    "github-panel",
    "vscodium-ide",
    "research-marimo",
    "video-editor",
    "amble-design",
    "amble-notebooks",
    "craft-anything",
    "amble-organization",
    "amble-phone-data",
  ]);
  expect(new Set(builtExtensions.map((entry) => entry.id)).size).toBe(builtExtensions.length);
});

test("every curated product declares a valid category and only capability packs are add-ons", () => {
  const addons = new Set(["video-editor", "amble-design", "amble-phone-data"]);
  for (const entry of builtExtensions) {
    expect(entry).toHaveProperty("category");
    expect(PluginCategorySchema.parse(entry.category)).toBe(
      addons.has(entry.id) ? "addon" : "plugin",
    );
  }
});

test.each(["extension", undefined, null, 42])("rejects a curated category of %j", (category) => {
  expect(() => PluginCategorySchema.parse(category)).toThrow();
});

test("product search and desktop platform filters retain package identity and licensing", () => {
  expect(filterBuiltExtensions("AmbleCode", "all")).toHaveLength(builtExtensions.length);
  // Amble's own extensions are Apache-2.0 since the source release; only the VSCodium IDE keeps MIT.
  expect(filterBuiltExtensions("  APACHE-2.0 ", "windows").map((entry) => entry.id)).toEqual([
    "amble-teams",
    "terminal-appearance",
    "github-panel",
    "research-marimo",
    "video-editor",
    "amble-design",
    "amble-notebooks",
    "craft-anything",
    "amble-organization",
    "amble-phone-data",
  ]);
  expect(filterBuiltExtensions("reactive python", "macos").map((entry) => entry.id)).toEqual([
    "research-marimo",
  ]);
  expect(filterBuiltExtensions("notebooks", "linux").map((entry) => entry.id)).toEqual([
    "research-marimo",
    "amble-notebooks",
  ]);
  expect(filterBuiltExtensions("", "android")).toEqual([]);
  expect(filterBuiltExtensions("", "ios")).toEqual([]);
  expect(filterBuiltExtensions("unknown tool", "all")).toEqual([]);
});

test("unpublished and held products retain concrete setup and release limits", () => {
  for (const entry of builtExtensions) {
    expect(entry.requirements.length).toBeGreaterThan(0);
    expect(entry.setup.length).toBeGreaterThan(0);
    expect(entry.reason.length).toBeGreaterThan(0);
    expect(["source", "held"]).toContain(entry.status);
    expect(entry).not.toHaveProperty("download");
  }
  // marimo Notebooks is held: its package is published, installed acceptance is pending
  // (acdb9273 holds it in both catalogues; the curated add-on list excludes it too).
  // Phone data is held because it is not published; its entry explains it before anyone can.
  expect(
    builtExtensions.filter((entry) => entry.status === "held").map((entry) => entry.id),
  ).toEqual(["research-marimo", "amble-phone-data"]);
});

test("every non-held product declares an exact published release tag", () => {
  for (const entry of builtExtensions) {
    if (entry.status === "held") continue;
    expect(entry.releaseTag).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u);
    expect(entry.releaseTag!.endsWith(`-v${entry.version}`)).toBe(true);
  }
});

test("every product explains itself, its data access and where it is built from", () => {
  for (const entry of builtExtensions) {
    expect(entry.overview?.length, `${entry.id} overview`).toBeGreaterThan(0);
    expect(entry.dataAccess?.length, `${entry.id} dataAccess`).toBeGreaterThan(0);
    expect(entry.credits?.length, `${entry.id} credits`).toBeGreaterThan(0);
  }
});

test("Amble Design and Video editor credit the projects they are built from", () => {
  const credits = (id: string) =>
    (builtExtensions.find((entry) => entry.id === id)?.credits ?? []).join(" ");
  expect(credits("amble-design")).toContain("Open CoDesign");
  expect(credits("amble-design")).toContain("OpenDesign");
  expect(credits("video-editor")).toContain("OpenReel");
  expect(credits("video-editor")).toContain("Transformers.js");
});

test("agent operations are declared only by the packages that advertise them", () => {
  const withOperations = builtExtensions.filter((entry) => entry.agentOperations?.length);
  expect(withOperations.map((entry) => entry.id)).toEqual([
    "video-editor",
    "amble-design",
    "amble-notebooks",
  ]);
  for (const entry of withOperations) {
    const methods = entry.agentOperations!.map((operation) => operation.method);
    expect(new Set(methods).size).toBe(methods.length);
    for (const operation of entry.agentOperations!) {
      expect(operation.method).toMatch(/^[a-z][a-z0-9._-]*$/u);
      expect(operation.title.length).toBeGreaterThan(0);
      expect(operation.description.length).toBeGreaterThan(0);
    }
  }
});

test("search reaches a package through the agent operations it declares", () => {
  expect(
    filterBuiltExtensions("export", "all")
      .map((entry) => entry.id)
      .sort(),
  ).toEqual(["amble-design", "video-editor"]);
  expect(filterBuiltExtensions("export", "android")).toEqual([]);
});
