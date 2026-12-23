import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createDaemonTestContext } from "../../../server/test-utils/daemon-test-context.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

test("real Session and compiled SDK observe a registered local script failure without an agent", async () => {
  const directory = createTempDirSync("amble-event-production-", { cleanup: "manual" });
  writeFileSync(
    join(directory, "paseo.json"),
    JSON.stringify({ scripts: { failing: { type: "script", command: "exit 7" } } }),
  );
  const ctx = await createDaemonTestContext({
    pluginsEnabled: false,
    mcpEnabled: false,
    autoArchiveAfterMerge: false,
  });
  try {
    const created = await ctx.client.createWorkspace({
      source: { kind: "directory", path: directory },
    });
    expect(created.workspace).toBeTruthy();
    const scope = {
      projectId: created.workspace!.projectId,
      workspaceId: created.workspace!.id,
      scriptName: "failing",
    };
    const before = await ctx.client.eventResponsibilitySnapshot(scope);
    expect(before).toMatchObject({
      enabled: false,
      monitoring: "connected_session",
      proposals: [],
    });
    await ctx.client.eventResponsibilitySetEnabled({ ...scope, enabled: true });
    // Actual producer wiring remains owned by normal workspace scripts/terminal lifecycle.
    const launch = await ctx.client.startWorkspaceScript(scope.workspaceId, scope.scriptName);
    expect(launch.error).toBeNull();
    expect(launch.terminalId).toBeTruthy();
    await expect
      .poll(
        async () => {
          const proposals = (await ctx.client.eventResponsibilitySnapshot(scope)).proposals;
          const runtime = ctx.daemon.daemon.scriptRuntimeStore.get(scope);
          if (!proposals.length && runtime?.lifecycle === "stopped")
            console.info("fixture producer stopped", {
              lifecycle: runtime.lifecycle,
              exitCode: runtime.exitCode,
              executionId: runtime.executionId,
            });
          return proposals.length;
        },
        { timeout: 10000 },
      )
      .toBe(1);
    const observed = await ctx.client.eventResponsibilitySnapshot(scope);
    expect(observed.proposals[0].exitCode).toBe(7);
    expect(observed.proposals[0].executionId).toBe(
      ctx.daemon.daemon.scriptRuntimeStore.get(scope)?.executionId,
    );
    expect(ctx.daemon.daemon.agentManager.listAgents()).toHaveLength(0);
    const claim = await ctx.client.eventResponsibilityClaim({
      ...scope,
      proposalId: observed.proposals[0].id,
    });
    expect(claim.workspaceId).toBe(scope.workspaceId);
    expect((await ctx.client.eventResponsibilitySnapshot(scope)).proposals[0].state).toBe(
      "handed_off",
    );
    await expect(
      ctx.client.eventResponsibilityClaim({ ...scope, proposalId: claim.proposalId }),
    ).rejects.toMatchObject({
      requestType: "workspace.event.responsibility.claim.request",
      code: "event_responsibility_already_handed_off",
    });
    await expect(
      ctx.client.eventResponsibilitySnapshot({ ...scope, projectId: "unregistered-project" }),
    ).rejects.toMatchObject({
      requestType: "workspace.event.responsibility.snapshot.request",
      code: "event_responsibility_denied",
    });
    expect(ctx.daemon.daemon.agentManager.listAgents()).toHaveLength(0);
  } finally {
    await ctx.cleanup();
    removeTempDirSync(directory);
  }
});
