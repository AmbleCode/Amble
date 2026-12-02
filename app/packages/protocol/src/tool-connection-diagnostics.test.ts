import { expect, test } from "vitest";
import { ToolLaunchSchema } from "./tool-connection-diagnostics.js";

test("native adapter lineage is additive; old launches retain their selected account identity", () => {
  const old = {
    agentId: "agent",
    provider: "opaque-account",
    status: "matches",
    authentication: "not-established-by-sdk-probe",
    discovery: "native-discovery-not-reported",
  };
  expect(ToolLaunchSchema.parse(old)).toEqual(old);
  expect(ToolLaunchSchema.parse({ ...old, nativeMcpAdapter: "codex" })).toEqual({
    ...old,
    nativeMcpAdapter: "codex",
  });
  const legacy = ToolLaunchSchema.omit({ nativeMcpAdapter: true });
  expect(legacy.parse({ ...old, nativeMcpAdapter: "codex" })).toEqual(old);
  expect(ToolLaunchSchema.safeParse({ ...old, nativeMcpAdapter: "codex-looking" }).success).toBe(
    false,
  );
});
