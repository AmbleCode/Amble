import { expect, test } from "vitest";
import { resolve } from "node:path";
import { discoverScopedUsageAccount, usageReferenceScope } from "./index.js";

const dir = resolve("/accounts/work");

test("a sign-in reference scopes discovery to its own directory and nothing else", () => {
  expect(usageReferenceScope("claude", { configDir: dir })).toEqual({
    kind: "session",
    provider: "claude",
    env: { CLAUDE_CONFIG_DIR: dir },
  });
  expect(usageReferenceScope("codex", { codexHome: dir })).toEqual({
    kind: "session",
    provider: "codex",
    env: { CODEX_HOME: dir },
  });
});

test("other references and inputs carrying anything else are not resolved by scope", () => {
  expect(usageReferenceScope("claude", { configDir: dir, apiKey: "secret" })).toBeNull();
  expect(usageReferenceScope("claude", { configDir: "relative" })).toBeNull();
  expect(usageReferenceScope("codex", { configDir: dir })).toBeNull();
  expect(usageReferenceScope("opencode-go", { apiKey: "secret" })).toBeNull();
  expect(usageReferenceScope("claude", { route: { store: "claude", path: dir } })).toBeNull();
});

test("only one discovered login identifies the account", async () => {
  const scope = usageReferenceScope("codex", { codexHome: dir })!;
  const login = { key: "work", input: { route: { store: "codex", path: dir } } };
  expect(await discoverScopedUsageAccount({ discover: async () => [login] }, scope)).toEqual(login);
  expect(await discoverScopedUsageAccount({ discover: async () => [] }, scope)).toBeNull();
  expect(
    await discoverScopedUsageAccount(
      { discover: async () => [login, { ...login, key: "b" }] },
      scope,
    ),
  ).toBeNull();
  await expect(
    discoverScopedUsageAccount({ discover: async () => [{ key: "bad key", input: {} }] }, scope),
  ).rejects.toThrow();
});
