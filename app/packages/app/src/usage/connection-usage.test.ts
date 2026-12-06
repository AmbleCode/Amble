import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n/i18next";
import { formatTimeOfDay } from "@/utils/time";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { applyConnectionUsage, connectionUsageLabel } from "./connection-usage";

function provider(id: string, modelIds: string[] = []): ProviderSelectorProvider {
  return {
    id,
    label: id,
    modelSelection: {
      kind: "models",
      rows: modelIds.map((modelId) => ({
        favoriteKey: `${id}:${modelId}`,
        provider: id,
        providerLabel: id,
        modelId,
        modelLabel: modelId,
      })),
    },
  };
}

describe("connection usage", () => {
  it("gives each model its own reading, else its connection's, and leaves the rest alone", () => {
    const plain = provider("claude");
    const scoped = provider("codex", ["gpt-5", "gpt-5-mini"]);
    const providers = applyConnectionUsage([plain, scoped], {
      providers: new Map([["codex", { usedPct: 87, backAt: null }]]),
      models: new Map([["codex:gpt-5", { usedPct: null, backAt: "2026-12-05T21:40:00.000Z" }]]),
    });
    expect(providers[0]).toBe(plain);
    expect(providers[1]).toMatchObject({ usage: { usedPct: 87, backAt: null } });
    const second = providers[1]!;
    if (second.modelSelection.kind !== "models") throw new Error("expected models");
    expect(second.modelSelection.rows[0]).toMatchObject({
      modelId: "gpt-5",
      usage: { usedPct: null, backAt: "2026-12-05T21:40:00.000Z" },
    });
    expect(second.modelSelection.rows[1]).toMatchObject({
      modelId: "gpt-5-mini",
      usage: { usedPct: 87, backAt: null },
    });
  });

  it("returns the same providers when nothing was recorded", () => {
    const providers = [provider("claude")];
    expect(applyConnectionUsage(providers, { providers: new Map(), models: new Map() })).toBe(
      providers,
    );
  });

  it("reads back-at before the used share, then the used share with its forecast", async () => {
    await i18n.changeLanguage("en");
    const now = Date.parse("2026-12-05T20:00:00.000Z");
    const t = i18n.getFixedT("en");
    const backAt = "2026-12-05T21:40:00.000Z";
    const runsOutAt = "2026-12-05T20:50:00.000Z";
    expect(connectionUsageLabel({ usedPct: 95, backAt }, now, t)).toBe(
      `Back at ${formatTimeOfDay(new Date(backAt))}`,
    );
    expect(connectionUsageLabel({ usedPct: 87, backAt: null }, now, t)).toBe("87% used");
    expect(connectionUsageLabel({ usedPct: 87.4, backAt: null, runsOutAt }, now, t)).toBe(
      `87% used · runs out ${formatTimeOfDay(new Date(runsOutAt))}`,
    );
    // A back-at time that already passed says nothing; the share still does.
    expect(connectionUsageLabel({ usedPct: 40, backAt: "2026-12-05T19:00:00.000Z" }, now, t)).toBe(
      "40% used",
    );
    expect(connectionUsageLabel({ usedPct: null, backAt: null }, now, t)).toBeNull();
    expect(connectionUsageLabel(undefined, now, t)).toBeNull();
  });
});
