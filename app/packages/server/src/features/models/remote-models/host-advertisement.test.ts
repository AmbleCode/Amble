import { expect, test } from "vitest";
import { createDaemonTestContext } from "../../../server/test-utils/daemon-test-context.js";

// A real daemon, because the app shows "Update this computer" from this one answer: a handler
// that is mounted but not advertised is invisible to every client.
test("a current host advertises the remote models it serves", async () => {
  const ctx = await createDaemonTestContext({ pluginsEnabled: false, mcpEnabled: false });
  try {
    const features = ctx.client.getLastServerInfoMessage()?.features;
    expect(features?.remoteModels).toBe(true);
    expect(features?.remoteModelTerminalTools).toBe(true);
    await expect(ctx.client.remoteModels.getSelections()).resolves.toMatchObject({
      selections: [],
    });
  } finally {
    await ctx.cleanup();
  }
});
