import { describe, expect, test } from "vitest";
import {
  DIRECTORY_PAGE_SIZE,
  directoryCompatibility,
  directoryInstallBlock,
  directoryPage,
  directoryPinnedSourceUrl,
  directoryVisibleEntries,
  pluginDirectoryEntries,
  searchDirectory,
  type PluginDirectoryEntry,
} from "./model";

const entry: PluginDirectoryEntry = {
  id: "original-author/workboard",
  name: "Workboard",
  description: "Tasks in the workspace",
  author: { name: "Original Author", github: "original-author" },
  license: "MIT",
  sourceUrl: "https://github.com/original-author/workboard",
  licenseUrl: "https://cdn.jsdelivr.net/npm/workboard@1.0.0/LICENSE",
  version: "1.0.0",
  runtimeId: "shared-manifest-id",
  categories: ["productivity", "workspaces"],
  requirements: { paseo: ">=0.11.0" },
  installInput: { source: "npm:workboard@1.0.0" },
  verification: { status: "not-tested", foundationVersion: "0.11.2" },
};

test("search combines name, original author, handle and categories without mutating the catalog", () => {
  const rows = [entry, { ...entry, id: "other/theme", name: "Theme", categories: ["themes"] }];
  expect(searchDirectory(rows, "  WORKBOARD Original productivity ")).toEqual([entry]);
  expect(searchDirectory(rows, "original-author workspaces")).toEqual([entry]);
  expect(searchDirectory(rows, "workboard themes")).toEqual([]);
  expect(searchDirectory(rows, "   ")).toEqual(rows);
  expect(rows).toHaveLength(2);
});

test("bundled catalog can be searched and paged without rendering every entry", () => {
  const first = pluginDirectoryEntries[0]!;
  expect(searchDirectory(pluginDirectoryEntries, first.id)).toContain(first);
  const initial = directoryPage(pluginDirectoryEntries, 0);
  expect(initial.entries).toHaveLength(DIRECTORY_PAGE_SIZE);
  const next = directoryPage(pluginDirectoryEntries, 1);
  expect(next.entries.some((row) => initial.entries.includes(row))).toBe(false);
  const last = directoryPage(pluginDirectoryEntries, Number.MAX_SAFE_INTEGER);
  expect(last.page).toBe(last.pageCount - 1);
  expect(last.entries.at(-1)).toEqual(directoryVisibleEntries(pluginDirectoryEntries).at(-1));
  expect(directoryPage([], -5)).toEqual({ page: 0, pageCount: 1, entries: [], start: 0 });
  expect(directoryPage(pluginDirectoryEntries, NaN).page).toBe(0);
});

test("audited source links retain exact npm versions or Git commit paths", () => {
  expect(directoryPinnedSourceUrl(entry)).toBe("https://cdn.jsdelivr.net/npm/workboard@1.0.0/");
  const git = {
    ...entry,
    sourceUrl: `${entry.sourceUrl}/tree/abc123`,
    installInput: { source: "github:original-author/workboard", ref: "abc123" },
  };
  expect(directoryPinnedSourceUrl(git)).toBe(git.sourceUrl);
});

describe("licence and compatibility are independent", () => {
  test.each(["MIT", "Apache-2.0"] as const)("%s does not imply runtime acceptance", (license) => {
    expect(directoryCompatibility({ ...entry, license }).label).toBe("Not tested with Amble");
  });
  test.each([
    ["static-check-passed", "Static check passed", "unverified"],
    ["static-check-failed", "Static check failed", "unavailable"],
    ["runtime-smoke-passed", "Runtime smoke check passed", "remain unverified"],
  ] as const)("%s has appropriately limited feedback", (status, label, caveat) => {
    const result = directoryCompatibility({
      ...entry,
      verification: { ...entry.verification, status },
    });
    expect(result.label).toBe(label);
    expect(result.explanation).toContain(caveat);
  });
});

test("installation respects failure, host/platform, busy and exact source identity gates", () => {
  const available = { canInstall: true, busy: false };
  expect(directoryInstallBlock(entry, available)).toBeNull();
  expect(
    directoryInstallBlock(entry, { ...available, installedIds: [entry.runtimeId] }),
  ).toBeNull();
  expect(directoryInstallBlock(entry, { ...available, installedIds: [entry.id] })).toContain(
    "Already installed",
  );
  expect(
    directoryInstallBlock(entry, {
      ...available,
      canInstall: false,
      installUnavailableReason: "Connect to the selected computer.",
    }),
  ).toBe("Connect to the selected computer.");
  expect(directoryInstallBlock(entry, { ...available, canInstall: false })).toContain(
    "unavailable",
  );
  expect(directoryInstallBlock(entry, { ...available, busy: true })).toContain("Wait");
  const failed = {
    ...entry,
    verification: { ...entry.verification, status: "static-check-failed" as const },
  };
  expect(directoryInstallBlock(failed, available)).toContain(
    "failed its static compatibility check",
  );
});

test.each([
  [
    "missing-dependency",
    "Dependency setup needed",
    "warning",
    "validation environment lacked required dependencies",
  ],
  [
    "requirements",
    "SDK version mismatch",
    "error",
    "declared foundation SDK range excludes the checked target",
  ],
  [
    "archive-materialization",
    "Source review needed",
    "warning",
    "artifact layout stopped the check before compilation",
  ],
] as const)(
  "%s distinguishes a validation hold from a broken plugin",
  (failureKind, label, variant, evidence) => {
    const held: PluginDirectoryEntry = {
      ...entry,
      verification: { ...entry.verification, status: "static-check-failed", failureKind },
    };
    const result = directoryCompatibility(held);
    expect(result.label).toBe(label);
    expect(result.variant).toBe(variant);
    expect(result.explanation).toContain(evidence);
    expect(directoryInstallBlock(held, { canInstall: true, busy: false })).toBe(result.explanation);
    if (failureKind !== "requirements") expect(result.explanation).toContain("remains unverified");
  },
);

test("public projection hides all errors before search and pagination without deleting audit entries", () => {
  const hidden = {
    ...entry,
    id: "hidden/incompatible",
    name: "Hidden incompatible",
    verification: {
      ...entry.verification,
      status: "static-check-failed" as const,
      failureKind: "requirements" as const,
    },
  };
  const unclassified = {
    ...hidden,
    id: "hidden/unknown",
    verification: { ...hidden.verification, failureKind: undefined },
  };
  const yellow = {
    ...hidden,
    id: "visible/setup",
    name: "Visible setup",
    verification: { ...hidden.verification, failureKind: "missing-dependency" as const },
  };
  const audited = [hidden, unclassified, entry, yellow];
  expect(directoryVisibleEntries(audited)).toEqual([entry, yellow]);
  expect(searchDirectory(audited, "hidden")).toEqual([]);
  expect(searchDirectory(audited, "")).toEqual([entry, yellow]);
  expect(directoryPage(audited, 0).entries).toEqual([entry, yellow]);
  expect(directoryPage([hidden, unclassified], 99)).toEqual({
    page: 0,
    pageCount: 1,
    entries: [],
    start: 0,
  });
  expect(audited).toHaveLength(4);
});

test("actual catalog holds 263 audit records and 2 Amble plugins and exposes 259 with only narrow smoke checks green", () => {
  const visible = directoryVisibleEntries(pluginDirectoryEntries);
  expect(pluginDirectoryEntries).toHaveLength(265);
  expect(visible).toHaveLength(259);
  expect(visible.filter((row) => directoryCompatibility(row).variant === "warning")).toHaveLength(
    40,
  );
  expect(visible.filter((row) => directoryCompatibility(row).variant === "success")).toHaveLength(
    3,
  );
  expect(visible.filter((row) => directoryCompatibility(row).variant === "muted")).toHaveLength(
    216,
  );
  const hidden = pluginDirectoryEntries.filter((row) => !visible.includes(row));
  expect(hidden).toHaveLength(6);
  expect(hidden.every((row) => row.verification.failureKind === "requirements")).toBe(true);
});

test("status wording names the foundation SDK and keeps static and theme smoke evidence separate", () => {
  for (const status of ["not-tested", "static-check-passed", "runtime-smoke-passed"] as const) {
    const result = directoryCompatibility({
      ...entry,
      verification: { ...entry.verification, status },
    });
    expect(result.explanation).toContain("Amble foundation SDK 0.11.2");
    expect(result.explanation).not.toMatch(/Amble (?:version |v)?0\.11\.2/);
    if (status === "static-check-passed") {
      expect(result.variant).toBe("muted");
      expect(result.explanation).toContain("runtime unverified");
    }
    if (status === "runtime-smoke-passed") {
      expect(result.variant).toBe("success");
      expect(result.explanation).toContain(
        "Only isolated theme registration, schema validation and cleanup",
      );
      expect(result.explanation).toContain("Rendering, installed-device behavior, CSP");
    }
  }
});
