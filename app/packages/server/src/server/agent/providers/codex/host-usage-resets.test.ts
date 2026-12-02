import { expect, test } from "vitest";
import { codexResetRuntimeSettings } from "./host-usage-resets.js";

test("reads Codex's saved command and environment over the settings the host started with", () => {
  const started = { env: { CODEX_HOME: "/started", KEEP: "1" } };
  expect(codexResetRuntimeSettings(started, undefined)).toEqual(started);
  expect(
    codexResetRuntimeSettings(started, {
      command: ["codex-beta"],
      env: { CODEX_HOME: "/saved" },
    }),
  ).toEqual({
    command: { mode: "replace", argv: ["codex-beta"] },
    env: { CODEX_HOME: "/saved", KEEP: "1" },
  });
});
