import { describe, expect, it } from "vitest";
import {
  matchesPluginKind,
  pluginKindLabelKey,
  primaryPluginKind,
  type PluginKindFilter,
} from "./plugins-page-kinds";

describe("plugin presentation kinds", () => {
  it("prefers tool when a plugin contributes both kinds", () => {
    expect(primaryPluginKind({ kinds: ["interface", "tool"] })).toBe("tool");
    expect(primaryPluginKind({ kinds: ["tool"] })).toBe("tool");
  });

  it("labels interface-only and unknown plugins without guessing", () => {
    expect(primaryPluginKind({ kinds: ["interface"] })).toBe("interface");
    expect(primaryPluginKind({})).toBe("unknown");
    expect(primaryPluginKind({ kinds: undefined })).toBe("unknown");
  });

  it("filters by primary kind and keeps all visible", () => {
    const cases: Array<[PluginKindFilter, string[], boolean]> = [
      ["all", [], true],
      ["all", ["tool"], true],
      ["tool", ["tool"], true],
      ["tool", ["interface"], false],
      ["tool", [], false],
      ["interface", ["interface"], true],
      ["interface", ["tool"], false],
      ["interface", [], false],
    ];
    for (const [filter, kinds, expected] of cases) {
      expect(matchesPluginKind({ kinds: kinds as never }, filter)).toBe(expected);
    }
  });

  it("never returns an empty label key", () => {
    for (const kind of ["tool", "interface", "unknown"] as const) {
      expect(pluginKindLabelKey(kind)).toMatch(/^settings\.plugins\.types\./);
    }
  });
});
