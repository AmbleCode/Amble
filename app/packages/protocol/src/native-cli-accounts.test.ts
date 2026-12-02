import { expect, test } from "vitest";
import { providerSwitchingSource, distinctSwitchingProviders } from "./provider-switching.js";
import { nativeAccountGroupLabel } from "./native-cli-accounts.js";

test("native multi-service accounts require an explicit valid service and never mix pools", () => {
  expect(providerSwitchingSource({ cliAccountSource: "codex" })).toBe("cli:codex");
  expect(providerSwitchingSource({ cliAccountSource: "copilot" })).toBe("cli:copilot");
  expect(providerSwitchingSource({ cliAccountSource: "gemini" })).toBe("cli:gemini");
  expect(nativeAccountGroupLabel("cli:gemini")).toBe("Gemini CLI accounts");
  for (const cliAccountSource of ["pi", "omp", "opencode"] as const) {
    expect(providerSwitchingSource({ cliAccountSource })).toBeUndefined();
    expect(
      providerSwitchingSource({ cliAccountSource, cliAccountService: "../private" }),
    ).toBeUndefined();
    const first = providerSwitchingSource({ cliAccountSource, cliAccountService: "anthropic" });
    expect(first).toBe(`cli:${cliAccountSource}:anthropic`);
    expect(first).not.toBe(
      providerSwitchingSource({ cliAccountSource, cliAccountService: "openai-codex" }),
    );
    expect(first).not.toBe(providerSwitchingSource({ directKeySource: "anthropic" }));
  }
});

test("native service groups keep provider identity and collapse duplicate login homes", () => {
  expect(nativeAccountGroupLabel("cli:omp:anthropic")).toBe("Oh My Pi · anthropic accounts");
  expect(nativeAccountGroupLabel("cli:copilot")).toBe("Copilot accounts");
  expect(nativeAccountGroupLabel("connections:opencode:opencode-go")).toBe("OpenCode Go accounts");
  expect(nativeAccountGroupLabel("connections:opencode:opencode")).toBe("OpenCode Zen accounts");
  expect(nativeAccountGroupLabel("cli:opencode:openai")).toBe("OpenCode · openai accounts");
  expect(
    distinctSwitchingProviders([
      { id: "work", cliAccountKey: "original" },
      { id: "alias", cliAccountKey: "original" },
      { id: "personal", cliAccountKey: "separate" },
    ]).map((entry) => entry.id),
  ).toEqual(["work", "personal"]);
});
