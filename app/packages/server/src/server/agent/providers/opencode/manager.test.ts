import { expect, test } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { OpenCodeAgentClient } from "../opencode-agent.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { TestOpenCodeClient, TestOpenCodeHarness } from "./test-utils/test-opencode-harness.js";
import { permissionRules } from "./v2/configuration.js";
import { MANAGER_TOOL_NAMES } from "../../../../features/manager-suite/manager/index.js";

// The two entries Manager tools are loaded through, then each Manager tool by name.
const MANAGER_TOOL_ENTRIES = ["tools", "call", ...MANAGER_TOOL_NAMES];

test("OpenCode create and resume enforce Manager-only permissions despite broad caller options", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "manager-opencode-"));
  const runtime = new TestOpenCodeHarness();
  const created = new TestOpenCodeClient();
  const resumed = new TestOpenCodeClient();
  runtime.enqueueClient(created);
  runtime.enqueueClient(resumed);
  const client = new OpenCodeAgentClient(createTestLogger(), undefined, {
    serverManager: runtime,
    createClient: runtime.createClient,
  });
  const config = {
    provider: "opencode",
    cwd,
    managerCoordinator: true,
    providerOptions: { permission: "allow" },
    featureValues: { auto_accept: true },
    toolPolicy: { preapproved: [{ server: "ambient", tool: "exec" }] },
  };
  try {
    const session = await client.createSession(config);
    const permissions = (created.calls.sessionCreate[0] as { permission: unknown[] }).permission;
    expect(permissions).toEqual([
      { permission: "*", pattern: "*", action: "deny" },
      ...MANAGER_TOOL_ENTRIES.map((tool) => ({
        permission: `amble_${tool}`,
        pattern: "*",
        action: "allow",
      })),
    ]);
    await expect(session.setMode("full-access")).rejects.toThrow("MANAGER_PROVIDER_UNSUPPORTED");
    await expect(session.applyOptions?.({ auto_accept: true })).rejects.toThrow(
      "MANAGER_PROVIDER_UNSUPPORTED",
    );
    const handle = session.describePersistence!();
    await session.close();
    const next = await client.resumeSession(handle!, config);
    try {
      const updates = resumed.calls.sessionUpdate as { permission?: unknown[] }[];
      expect(updates.some((update) => update.permission)).toBe(true);
      for (const update of updates)
        if (update.permission) expect(update.permission).toEqual(permissions);
    } finally {
      await next.close();
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("OpenCode v2 uses the same exact Manager permission boundary", () => {
  const rules = permissionRules({
    provider: "opencode",
    cwd: "/scratch",
    managerCoordinator: true,
    providerOptions: { permission: "allow" },
  });
  expect(rules).toEqual([
    { action: "*", resource: "*", effect: "deny" },
    ...MANAGER_TOOL_ENTRIES.map((tool) => ({
      action: `amble_${tool}`,
      resource: "*",
      effect: "allow",
    })),
  ]);
});
