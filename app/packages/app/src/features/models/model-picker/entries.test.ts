import { describe, expect, it } from "vitest";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { buildPickerEntries } from "./entries";

function provider(id: string): ProviderSelectorProvider {
  return { id, label: id, modelSelection: { kind: "models", rows: [] } };
}

describe("picker entry usage", () => {
  it("shows a connection's back-at or used share in the rail instead of a count", () => {
    const { details } = buildPickerEntries(
      [{ ...provider("codex"), usage: { usedPct: 87, backAt: null } }],
      "not checked",
      () => "87% used",
    );
    expect(details.get("codex")).toEqual({ kind: "status", text: "87% used" });
  });

  it("keeps the ordinary detail when no usage label is produced", () => {
    const { details } = buildPickerEntries(
      [{ ...provider("codex"), usage: { usedPct: null, backAt: null } }],
      "not checked",
      () => null,
    );
    expect(details.get("codex")).toBeUndefined();
  });
});
