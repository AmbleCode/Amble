import path from "node:path";
import { expect, test, vi } from "vitest";
import { runPluginCheckCommand } from "./check.js";

// Route the CLI's public authoring import to its current source implementation;
// the installed server dist predates the concurrent SDK rename and Chords bridge.
vi.mock(
  "@getpaseo/server/plugin-authoring",
  () => import("../../../../server/src/server/plugins/authoring/index.js"),
);

test("plugin check admits the actual Chords quick-actions example without installing it", async () => {
  const directory = path.resolve(__dirname, "../../../../../plugin-examples/chords-quick-actions");
  const result = await runPluginCheckCommand(directory);
  expect(result.data.id).toBe("chords-quick-actions");
  expect(result.data.status).toBe("static-check-passed");
  expect(result.data.preparation).toBe("not-declared");
  expect(result.data.entries.server).toBeNull();
});
