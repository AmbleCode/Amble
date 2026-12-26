import { expect, test } from "vitest";
import { createDaemonTestContext } from "../test-utils/daemon-test-context.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

// Apps normalize workspace directories, so the cwd they send need not match the stored spelling.
test("admits the app's spelling of a workspace directory", async () => {
  const cwd = await createTempDir("dependency-alerts-", { cleanup: "manual" });
  let ctx: Awaited<ReturnType<typeof createDaemonTestContext>> | undefined;
  try {
    ctx = await createDaemonTestContext();
    const created = await ctx.client.createWorkspace({
      source: { kind: "directory", path: cwd },
    });
    if (!created.workspace) throw new Error(created.error ?? "Missing workspace");
    const workspace = created.workspace;
    const spelled = `${workspace.workspaceDirectory.replace(/\\/g, "/")}/`;
    // No origin remote: reaching that answer proves the host admitted the request.
    await expect(
      ctx.client.getDependencyAlerts({ workspaceId: workspace.id, cwd: spelled }),
    ).rejects.toMatchObject({ code: "DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY" });
    await expect(
      ctx.client.getDependencyAlerts({ workspaceId: workspace.id, cwd: `${spelled}elsewhere` }),
    ).rejects.toMatchObject({ code: "DEPENDENCY_ALERTS_DENIED" });
  } finally {
    await ctx?.cleanup();
    await removeTempDir(cwd);
  }
});
