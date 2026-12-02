import { expect, test } from "vitest";
import { createDaemonTestContext } from "../../../server/test-utils/daemon-test-context.js";

// A real daemon: the app shows "Update this computer" from this answer, whatever the code does.
test("a current host advertises the capabilities it serves", async () => {
  const ctx = await createDaemonTestContext({ pluginsEnabled: false, mcpEnabled: false });
  try {
    const features = ctx.client.getLastServerInfoMessage()?.features;
    expect(features?.safeRewindPreview).toBe(true);
    expect(features?.amblePreviewPlanning).toBe(true);
  } finally {
    await ctx.cleanup();
  }
});
