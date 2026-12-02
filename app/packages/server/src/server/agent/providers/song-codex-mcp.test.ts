import { expect, test, vi } from "vitest";
import { CodexAppServerAgentClient } from "./codex-app-server-agent.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";

test("unqualified Codex managed creation and resume fail before native spawn or account probing", async () => {
  const client = new CodexAppServerAgentClient(createTestLogger());
  const spawn = vi
    .spyOn(client as unknown as { spawnAppServer(): Promise<never> }, "spawnAppServer")
    .mockRejectedValue(new Error("Must not spawn"));
  const config = { provider: "codex" as const, cwd: process.cwd() };
  const context = { agentId: "managed", mcpIsolation: "amble-only" as const };
  await expect(client.createSession(config, context)).rejects.toThrow(
    "SONG_CONNECTIONS_PROVIDER_UNSUPPORTED",
  );
  await expect(
    client.resumeSession(
      { sessionId: "existing", metadata: { cwd: process.cwd() } },
      config,
      context,
    ),
  ).rejects.toThrow("SONG_CONNECTIONS_PROVIDER_UNSUPPORTED");
  expect(spawn).not.toHaveBeenCalled();
});
