import { describe, expect, it } from "vitest";
import type { AgentModelDefinition } from "./agent-types.js";
import { normalizeAgentModelDefinition } from "./agent-types.js";
import {
  isModelRetired,
  parseUpkeepModel,
  resolveModelRetirement,
  resolveUpkeepModel,
} from "./model-retirement.js";

const NOW = Date.parse("2026-12-06T12:00:00Z");
const model = (id: string, extra: Partial<AgentModelDefinition> = {}): AgentModelDefinition => ({
  provider: "claude",
  id,
  label: id,
  ...extra,
});

describe("catalogue normalisation", () => {
  it("keeps a valid cost tier, retirement time and replacement", () => {
    const input = model("a", {
      costTier: "high",
      retiresAt: "2026-12-01T00:00:00Z",
      replacement: " b ",
    });
    expect(normalizeAgentModelDefinition(input)).toMatchObject({
      costTier: "high",
      retiresAt: "2026-12-01T00:00:00Z",
      replacement: "b",
    });
  });

  it("drops unusable values instead of passing them on", () => {
    const input = model("a", {
      costTier: "free" as never,
      retiresAt: "soon",
      replacement: "a",
    });
    const out = normalizeAgentModelDefinition(input);
    expect(out.costTier).toBeUndefined();
    expect(out.retiresAt).toBeUndefined();
    expect(out.replacement).toBeUndefined();
  });

  it("returns the same object when nothing needs fixing", () => {
    const input = model("a", { costTier: "low" });
    expect(normalizeAgentModelDefinition(input)).toBe(input);
  });
});

describe("retirement", () => {
  const models = [
    model("old", { retiresAt: "2026-11-01T00:00:00Z", replacement: "mid" }),
    model("mid", { retiresAt: "2026-12-01T00:00:00Z", replacement: "new" }),
    model("new"),
    model("later", { retiresAt: "2027-01-01T00:00:00Z", replacement: "new" }),
    model("orphan", { retiresAt: "2026-11-01T00:00:00Z", replacement: "missing" }),
    model("loop-a", { retiresAt: "2026-11-01T00:00:00Z", replacement: "loop-b" }),
    model("loop-b", { retiresAt: "2026-11-01T00:00:00Z", replacement: "loop-a" }),
  ];

  it("is retired only once its time has passed", () => {
    expect(isModelRetired(models[3]!, NOW)).toBe(false);
    expect(isModelRetired(models[0]!, NOW)).toBe(true);
    expect(isModelRetired({ retiresAt: "nope" }, NOW)).toBe(false);
  });

  it("follows a chain of retired replacements to a current model", () => {
    expect(resolveModelRetirement(models, "old", NOW)).toEqual({
      from: "old",
      to: "new",
      retiresAt: "2026-11-01T00:00:00Z",
    });
  });

  it("leaves a current, upcoming or unknown model alone", () => {
    expect(resolveModelRetirement(models, "new", NOW)).toBeNull();
    expect(resolveModelRetirement(models, "later", NOW)).toBeNull();
    expect(resolveModelRetirement(models, "ghost", NOW)).toBeNull();
  });

  it("reports a retirement with no usable replacement", () => {
    expect(resolveModelRetirement(models, "orphan", NOW)?.to).toBeNull();
    expect(resolveModelRetirement(models, "loop-a", NOW)?.to).toBeNull();
  });
});

describe("upkeep model", () => {
  const models = [
    model("old", { retiresAt: "2026-11-01T00:00:00Z", replacement: "new" }),
    model("new"),
  ];

  it("parses provider/model and rejects malformed labels", () => {
    expect(parseUpkeepModel("claude/new")).toEqual({ provider: "claude", model: "new" });
    expect(parseUpkeepModel("claude/")).toBeNull();
    expect(parseUpkeepModel("new")).toBeNull();
    expect(parseUpkeepModel(undefined)).toBeNull();
  });

  it("uses the label's model on the Bot's own provider", () => {
    expect(
      resolveUpkeepModel({ label: "claude/new", provider: "claude", models, now: NOW }),
    ).toEqual({
      model: "new",
    });
  });

  it("remaps a retired upkeep model and says what it replaced", () => {
    expect(
      resolveUpkeepModel({ label: "claude/old", provider: "claude", models, now: NOW }),
    ).toEqual({
      model: "new",
      remappedFrom: "old",
    });
  });

  it("never moves upkeep to another provider or an unlisted model", () => {
    expect(
      resolveUpkeepModel({ label: "codex/new", provider: "claude", models, now: NOW }),
    ).toBeNull();
    expect(
      resolveUpkeepModel({ label: "claude/ghost", provider: "claude", models, now: NOW }),
    ).toBeNull();
  });
});
