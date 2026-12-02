import { expect, test } from "vitest";
import { mergeDirectOpenCodeKeyConfig } from "./server-manager.js";

test("named OpenCode key overrides only its provider while preserving user settings", () => {
  const original = JSON.stringify({
    plugin: ["user-plugin"],
    theme: "dark",
    provider: {
      groq: { options: { timeout: 10 } },
      opencode: {
        options: { baseURL: "https://example.test", apiKey: "old" },
        models: { custom: {} },
      },
    },
  });
  const merged = JSON.parse(
    mergeDirectOpenCodeKeyConfig(original, "opencode", "OPENCODE_API_KEY", {
      OPENCODE_API_KEY: "named-secret",
    })!,
  );
  expect(merged.plugin).toEqual(["user-plugin"]);
  expect(merged.theme).toBe("dark");
  expect(merged.enabled_providers).toEqual(["opencode"]);
  expect(merged.provider.groq).toEqual({ options: { timeout: 10 } });
  expect(merged.provider.opencode.models).toEqual({ custom: {} });
  expect(merged.provider.opencode.options).toEqual({
    baseURL: "https://example.test",
    apiKey: "named-secret",
  });
  expect(mergeDirectOpenCodeKeyConfig(original, undefined, undefined, {})).toBe(original);
  expect(() => mergeDirectOpenCodeKeyConfig(original, "opencode", "OPENCODE_API_KEY", {})).toThrow(
    "Named OpenCode provider key is unavailable.",
  );
});

test("OpenCode routes use their own validated key variable", () => {
  const groq = JSON.parse(
    mergeDirectOpenCodeKeyConfig(undefined, "groq", "GROQ_API_KEY", {
      GROQ_API_KEY: "named-groq-secret",
      OPENCODE_API_KEY: "unrelated-secret",
    })!,
  );
  expect(groq.provider.groq.options.apiKey).toBe("named-groq-secret");
  expect(groq.enabled_providers).toEqual(["groq"]);
  expect(() =>
    mergeDirectOpenCodeKeyConfig(undefined, "groq", "OPENCODE_API_KEY", {
      OPENCODE_API_KEY: "unrelated-secret",
    }),
  ).toThrow("Named OpenCode provider source is unavailable.");
});
