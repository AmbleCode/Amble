import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import catalog from "./catalog.json";

const audit = readFileSync(
  new URL(
    "../../../../../../../docs/research/paseo-plugin-license-audit-20261016.csv",
    import.meta.url,
  ),
  "utf8",
);
const eligibleIds = audit
  .split(/\r?\n/)
  .filter((line) => line.includes(",permissive-text-found,"))
  .map((line) => line.slice(0, line.indexOf(",")));
const evidence = JSON.parse(
  readFileSync(
    new URL(
      "../../../../../../../docs/research/paseo-plugin-compatibility-20261016.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

// Amble's own plugins are not part of the third-party audit; their pins have their own check
// (scripts/check-official-plugin-pins.mjs).
const community = catalog.filter((entry) => !entry.id.startsWith("amble/"));
const official = catalog.filter((entry) => entry.id.startsWith("amble/"));

test("Amble's own entries install an Apache-2.0 repository at one commit", () => {
  expect(official.map((entry) => entry.id)).toEqual(["amble/amble-design", "amble/video-editor"]);
  for (const entry of official) {
    expect(entry.license).toBe("Apache-2.0");
    expect(entry.installInput.source).toMatch(/^github:AmbleCode\/[a-z-]+$/u);
    expect(entry.installInput.ref).toBe(entry.artifact.commit);
    expect(entry.sourceUrl).toContain(entry.artifact.commit);
    expect(entry.licenseUrl).toContain(entry.artifact.commit);
  }
});

test("catalog membership preserves the audited candidate set and licence exclusions", () => {
  expect(community).toHaveLength(263);
  expect(new Set(catalog.map((entry) => entry.id)).size).toBe(catalog.length);
  expect(community.map((entry) => entry.id).sort()).toEqual(eligibleIds.sort());
  for (const entry of community) {
    expect(["MIT", "Apache-2.0"]).toContain(entry.license);
    expect(entry.author.name.trim()).not.toBe("");
    expect(entry.author.github.toLowerCase()).toBe(entry.id.split("/")[0]);
  }
});

test("every install pin and compatibility label binds to the exact checked artifact", () => {
  const smokeIds = new Set(evidence.isolatedClientAcceptance.plugins);
  for (const entry of community) {
    const checked = evidence.plugins.find((candidate: { id: string }) => candidate.id === entry.id);
    expect(checked, entry.id).toBeDefined();
    expect(entry.artifact).toEqual(checked.artifact);
    expect(entry.archiveSha256).toBe(checked.archiveSha256);
    expect(entry.verification.foundationVersion).toBe(evidence.foundationVersion);
    expect(entry.verification.status).toBe(
      smokeIds.has(entry.id) ? "runtime-smoke-passed" : checked.status,
    );
    if (entry.artifact.kind === "npm") {
      expect(entry.installInput.source).toBe(
        `npm:${entry.artifact.package}@${entry.artifact.version}`,
      );
      expect(entry.licenseUrl).toContain(`@${entry.artifact.version}/`);
    } else {
      expect(entry.installInput.ref).toBe(entry.artifact.commit);
      expect(entry.sourceUrl).toContain(entry.artifact.commit);
      expect(entry.licenseUrl).toContain(entry.artifact.commit);
      if (entry.artifact.pluginPath)
        expect(entry.installInput.source.endsWith(`:${entry.artifact.pluginPath}`)).toBe(true);
    }
  }
});
