import { expect, test } from "vitest";
import { createDaemonTestContext } from "../test-utils/daemon-test-context.js";

// Dependency alerts was removed in 0.2.9. A 0.2.8 app hides it once the capability is gone, and
// a request that still arrives must get the ordinary unsupported answer, not a timeout.
test("answers a retired request as unsupported and keeps the connection", async () => {
  const ctx = await createDaemonTestContext();
  try {
    expect(ctx.client.getLastServerInfoMessage()?.features).not.toHaveProperty("dependencyAlerts");
    // Send what an older app sends; this client's own codec no longer knows the type.
    const older = ctx.client as unknown as {
      codec: { parseInbound(message: unknown): unknown };
      sendCorrelatedSessionRequest(input: {
        message: Record<string, unknown>;
        responseType: string;
      }): Promise<unknown>;
    };
    const parse = older.codec.parseInbound;
    older.codec.parseInbound = (message) => message;
    try {
      await expect(
        older.sendCorrelatedSessionRequest({
          message: {
            type: "workspace.dependency_alerts.request",
            workspaceId: "workspace",
            cwd: "/project",
          },
          responseType: "workspace.dependency_alerts.response",
        }),
      ).rejects.toMatchObject({ code: "unknown_schema" });
    } finally {
      older.codec.parseInbound = parse;
    }
    await expect(ctx.client.fetchAgents()).resolves.toBeDefined();
  } finally {
    await ctx.cleanup();
  }
});
