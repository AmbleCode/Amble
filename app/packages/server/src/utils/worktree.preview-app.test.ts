import { expect, test } from "vitest";
import type { PaseoConfig } from "@getpaseo/protocol/paseo-config-schema";
import { getScriptConfigs } from "./worktree.js";

const configs = (scripts: Record<string, unknown>) =>
  getScriptConfigs({ scripts } as unknown as PaseoConfig);

test("reads the app marker from a service script", () => {
  const result = configs({
    api: { type: "service", command: "node api.js", app: false },
    site: { type: "service", command: "vite", app: true },
    plain: { type: "service", command: "vite" },
  });
  expect(result.get("api")).toMatchObject({ app: false });
  expect(result.get("site")).toMatchObject({ app: true });
  expect(result.get("plain")).not.toHaveProperty("app");
});

test("a marker that is not a boolean fails safe to shareable, and plain scripts ignore it", () => {
  const result = configs({
    api: { type: "service", command: "node api.js", app: "no" },
    zero: { type: "service", command: "node z.js", app: 0 },
    task: { command: "vitest", app: false },
  });
  expect(result.get("api")).toMatchObject({ app: true });
  expect(result.get("zero")).toMatchObject({ app: true });
  expect(result.get("task")).not.toHaveProperty("app");
});
