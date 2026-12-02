import { expect, test } from "vitest";
import { observeToolConnectionLaunch, readToolConnectionLaunch } from "./launch.js";

test("native lineage is captured separately from selected account and bound to current session/registry", () => {
  const session = {};
  const lineage = { provider: "opaque-account", nativeMcpAdapter: "codex" as const };
  const config = { type: "http" as const, url: "http://localhost:1/mcp" };
  observeToolConnectionLaunch(session, { saved: config }, lineage);
  expect(readToolConnectionLaunch(session, "saved", lineage)).toEqual({
    known: true,
    config,
    nativeMcpAdapter: "codex",
  });
  lineage.provider = "changed-after-capture";
  expect(readToolConnectionLaunch(session, "saved", lineage)).not.toHaveProperty(
    "nativeMcpAdapter",
  );
  expect(readToolConnectionLaunch(session, "saved")).not.toHaveProperty("nativeMcpAdapter");
  expect(readToolConnectionLaunch({}, "saved", lineage)).toEqual({
    known: false,
    config: undefined,
  });
});

test("a matching configuration without captured lineage cannot qualify an alias", () => {
  const session = {};
  observeToolConnectionLaunch(session, { saved: { type: "http", url: "http://localhost:1/mcp" } });
  expect(
    readToolConnectionLaunch(session, "saved", {
      provider: "codex-looking",
      nativeMcpAdapter: "codex",
    }),
  ).not.toHaveProperty("nativeMcpAdapter");
});
