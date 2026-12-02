import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import { taskConnectionCatalog } from "@/features/work-tracking/task-connections/catalog";
import { botsPresetsResources } from "@/i18n/resources/bots-presets";
import { CONNECTION_PRESETS, PRESETS_NOT_INCLUDED, isPresetUrlValid } from "./presets";
import { buildPresetRows, presetAddTarget, resolvePresetServer } from "./presets-model";

const ALLOWED_FIELDS = [
  "auth",
  "documentationUrl",
  "id",
  "name",
  "officialHost",
  "paths",
  "reads",
  "source",
  "url",
  "writes",
];
const saved = (name: string, url: string): McpServerSummary => ({
  name,
  transport: "http",
  command: null,
  host: new URL(url).host,
  url,
  alwaysLoad: false,
  envNames: [],
  headerNames: [],
});

describe("preset data carries no secret and no authority (credential custody)", () => {
  it("has only the documented descriptive fields", () => {
    for (const preset of CONNECTION_PRESETS)
      expect(Object.keys(preset).sort(), preset.id).toEqual(ALLOWED_FIELDS);
  });

  it("has no header, environment, credential, permission or approval field anywhere", () => {
    const json = JSON.stringify(CONNECTION_PRESETS);
    expect(json).not.toMatch(
      /"(headers?|env|envNames|headerNames|token|secret|password|apiKey|credential|enabled|alwaysLoad|requiresApproval|grant|permission)"/i,
    );
  });

  it("has no secret-shaped value", () => {
    const json = JSON.stringify(CONNECTION_PRESETS);
    expect(json).not.toMatch(
      /(ghp_|github_pat_|sk-[A-Za-z0-9]|xox[abp]-|Bearer\s+\S|AKIA[0-9A-Z]{8})/,
    );
    for (const preset of CONNECTION_PRESETS) {
      expect(isPresetUrlValid(preset.url), preset.id).toBe(true);
      const url = new URL(preset.url);
      expect(url.protocol).toBe("https:");
      expect(url.username + url.password + url.search + url.hash).toBe("");
      expect(url.hostname).toBe(preset.officialHost);
      expect(preset.paths).toContain(url.pathname.replace(/\/+$/, ""));
    }
  });

  it("has unique ids and names, and every preset names a verification source", () => {
    expect(new Set(CONNECTION_PRESETS.map((p) => p.id)).size).toBe(CONNECTION_PRESETS.length);
    for (const preset of CONNECTION_PRESETS)
      expect(preset.source.length, preset.id).toBeGreaterThan(20);
  });

  it("keeps apps it could not verify out, and none of them is also a preset", () => {
    const ids = new Set(CONNECTION_PRESETS.map((p) => p.id));
    for (const entry of PRESETS_NOT_INCLUDED) {
      expect(ids.has(entry.id), entry.id).toBe(false);
      expect(entry.reason.length).toBeGreaterThan(10);
    }
    expect(PRESETS_NOT_INCLUDED.map((e) => e.id)).toEqual(
      expect.arrayContaining(["google-drive", "figma"]),
    );
  });

  it("matches the task-connections catalogue for GitHub and Linear", () => {
    for (const id of ["github", "linear"] as const) {
      const preset = CONNECTION_PRESETS.find((p) => p.id === id)!;
      const other = taskConnectionCatalog.find((c) => c.id === id)!;
      expect(preset.url).toBe(other.suggestedUrl);
      expect(preset.officialHost).toBe(other.officialHost);
    }
  });

  it("offers change actions only where the vendor has no read-only address", () => {
    expect(CONNECTION_PRESETS.filter((p) => p.writes.length).map((p) => p.id)).toEqual(["notion"]);
  });

  it("is bundled data: the modules never fetch or open a connection", () => {
    for (const file of ["presets.ts", "presets-model.ts", "presets-section.tsx"]) {
      const source = readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
      expect(source, file).not.toMatch(
        /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b|axios|node:https?|process\.env/,
      );
    }
  });

  it("uses only capability and auth strings that every locale defines", () => {
    for (const locale of Object.keys(botsPresetsResources) as Array<
      keyof typeof botsPresetsResources
    >) {
      const strings = botsPresetsResources[locale] as Record<string, string>;
      for (const preset of CONNECTION_PRESETS) {
        expect(strings[`auth_${preset.auth}`], `${locale} auth_${preset.auth}`).toBeTruthy();
        for (const id of [...preset.reads, ...preset.writes])
          expect(strings[`cap_${id}`], `${locale} cap_${id}`).toBeTruthy();
      }
    }
  });
});

describe("choosing a preset only drafts an add", () => {
  it("drafts a name and an address and nothing else", () => {
    for (const preset of CONNECTION_PRESETS) {
      const target = presetAddTarget(preset, []);
      expect(target).toEqual({
        mode: "add",
        suggestedName: preset.id,
        duplicateOf: {
          name: preset.id,
          transport: "http",
          url: preset.url,
          host: preset.officialHost,
          command: null,
          alwaysLoad: false,
          envNames: [],
          headerNames: [],
        },
      });
    }
  });

  it("picks a free name and never targets an existing server for edit or overwrite", () => {
    const notion = CONNECTION_PRESETS.find((p) => p.id === "notion")!;
    const target = presetAddTarget(notion, [
      saved("notion", "https://other.example.com/mcp"),
      saved("notion-2", "https://other.example.com/x"),
    ]);
    expect(target).toMatchObject({ mode: "add", suggestedName: "notion-3" });
  });

  it("refuses a preset whose address fails the https floor", () => {
    const bad = { ...CONNECTION_PRESETS[0]!, url: "http://mcp.notion.com/mcp" };
    expect(presetAddTarget(bad, [])).toBeNull();
    expect(buildPresetRows([], "", [bad])[0]).toMatchObject({ status: "unavailable" });
    const withKey = { ...CONNECTION_PRESETS[0]!, url: "https://u:p@mcp.notion.com/mcp?key=1" };
    expect(isPresetUrlValid(withKey.url)).toBe(false);
  });
});

describe("recognising a saved server", () => {
  const notion = CONNECTION_PRESETS.find((p) => p.id === "notion")!;
  it("matches by host and path, not by name", () => {
    expect(resolvePresetServer(notion, [saved("notion", "https://example.com/mcp")])).toBeNull();
    expect(
      resolvePresetServer(notion, [saved("anything", "https://mcp.notion.com/mcp/")])?.name,
    ).toBe("anything");
  });
  it("rejects look-alike hosts, other schemes, user info and other paths", () => {
    for (const url of [
      "https://mcp.notion.com.evil.test/mcp",
      "http://mcp.notion.com/mcp",
      "https://user:pw@mcp.notion.com/mcp",
      "https://mcp.notion.com/other",
      "https://evil.test/?u=https://mcp.notion.com/mcp",
    ])
      expect(resolvePresetServer(notion, [saved("n", url)]), url).toBeNull();
  });
  it("reports added, available, and filters by name, id or host", () => {
    const rows = buildPresetRows([saved("n", "https://mcp.notion.com/mcp")], "");
    expect(rows.find((r) => r.preset.id === "notion")).toMatchObject({
      status: "added",
      serverName: "n",
    });
    expect(rows.filter((r) => r.status === "available")).toHaveLength(
      CONNECTION_PRESETS.length - 1,
    );
    expect(buildPresetRows([], "LINEAR").map((r) => r.preset.id)).toEqual(["linear"]);
    expect(buildPresetRows([], "exa.ai").map((r) => r.preset.id)).toEqual(["exa"]);
    expect(buildPresetRows([], "zzz")).toEqual([]);
  });
});
