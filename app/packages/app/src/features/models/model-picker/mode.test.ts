import { describe, expect, it } from "vitest";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { effectivePickerMode, providersForMode } from "./mode";

const provider = (id: string) =>
  ({
    id,
    label: id,
    modelSelection: { kind: "models", rows: [{ provider: id }] },
  }) as unknown as ProviderSelectorProvider;
const providers = [provider("amble-routing"), provider("claude"), provider("codex")];
const ids = (rows: ProviderSelectorProvider[]) => rows.map((row) => row.id);

describe("model picker modes", () => {
  it("shows routing alone, one provider, or everything", () => {
    expect(ids(providersForMode(providers, "auto", "claude"))).toEqual(["amble-routing"]);
    expect(ids(providersForMode(providers, "simplified", "codex"))).toEqual(["codex"]);
    expect(ids(providersForMode(providers, "simplified", ""))).toEqual(["claude"]);
    expect(providersForMode(providers, "all", "claude")).toBe(providers);
  });

  it("follows the chat: Auto only while it is on routing", () => {
    const mode = (saved: "auto" | "simplified" | "all", selectedProvider: string) =>
      effectivePickerMode({ saved, selectedProvider, canAuto: true });
    expect(mode("auto", "claude")).toBe("all");
    expect(mode("simplified", "amble-routing")).toBe("auto");
    expect(mode("all", "amble-routing")).toBe("all");
    expect(mode("simplified", "claude")).toBe("simplified");
  });
});
