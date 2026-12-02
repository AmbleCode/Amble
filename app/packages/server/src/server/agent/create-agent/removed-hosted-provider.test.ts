import { describe, expect, it } from "vitest";
import { isRemovedHostedProvider, pickFallbackProvider } from "./removed-hosted-provider.js";

describe("a saved selection of a removed provider", () => {
  it("recognizes OmniRoute and hosted Amble AI, and nothing current", () => {
    for (const provider of ["omniroute", "amble-ai", "lyre-ai"])
      expect(isRemovedHostedProvider(provider)).toBe(true);
    for (const provider of ["claude", "amble-routing", "custom-gateway", undefined])
      expect(isRemovedHostedProvider(provider)).toBe(false);
  });

  it("never falls back onto a removed provider an older record still lists", () => {
    expect(
      pickFallbackProvider([
        { provider: "omniroute", status: "ready", preferredDefault: true },
        { provider: "codex", status: "ready" },
      ]),
    ).toBe("codex");
  });
});
