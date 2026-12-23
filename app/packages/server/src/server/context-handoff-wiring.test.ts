import { mkdirSync, mkdtempSync } from "node:fs";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { HANDOFF_STATE } from "../features/conversations/context-handoff/index.js";
import type { AgentClient, AgentSession } from "./agent/agent-sdk-types.js";
import { loadPersistedConfig } from "./persisted-config.js";
import { DaemonClient } from "./test-utils/daemon-client.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "./test-utils/paseo-daemon.js";
import { removeTempDirSync } from "../test-utils/temp-dir.js";

/** Reports every finished turn as having filled 95% of the context window. */
function reportNearlyFull(session: AgentSession): AgentSession {
  const subscribe = session.subscribe.bind(session);
  session.subscribe = (callback) =>
    subscribe((event) =>
      callback(
        event.type === "turn_completed"
          ? {
              ...event,
              usage: {
                ...event.usage,
                contextWindowUsedTokens: 95,
                contextWindowMaxTokens: 100,
              },
            }
          : event,
      ),
    );
  return session;
}

function nearlyFullClients(): Record<string, AgentClient> {
  const clients = createTestAgentClients();
  const codex = clients.codex!;
  const createSession = codex.createSession.bind(codex);
  codex.createSession = async (...args) => reportNearlyFull(await createSession(...args));
  return clients;
}

test("the running computer hands off a nearly full chat only while the setting is on", async () => {
  const artifactRoot = path.resolve(".artifacts");
  mkdirSync(artifactRoot, { recursive: true });
  const cwd = mkdtempSync(path.join(artifactRoot, "context-handoff-"));
  let daemon: Awaited<ReturnType<typeof createTestPaseoDaemon>> | undefined;
  let client: DaemonClient | undefined;
  try {
    daemon = await createTestPaseoDaemon({
      paseoHomeRoot: path.join(cwd, "home"),
      staticDir: path.join(cwd, "static"),
      pluginsEnabled: false,
      agentClients: nearlyFullClients(),
    });
    client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
    await client.connect();
    const runChat = async () => {
      const agent = await client!.createAgent({ config: { provider: "codex", cwd } });
      await client!.sendMessage(agent.id, "Say done");
      await client!.waitForFinish(agent.id);
      return agent.id;
    };
    const handoffState = async (agentId: string) =>
      (await client!.fetchAgent({ agentId }))?.agent.labels[HANDOFF_STATE];

    // The app offers the switch only when the computer reports the setting.
    expect((await client.getDaemonConfig()).config.autoContextHandoff).toBe(false);
    const leftAlone = await runChat();

    await client.patchDaemonConfig({ autoContextHandoff: true });
    expect(loadPersistedConfig(daemon.paseoHome).daemon?.autoContextHandoff).toBe(true);
    const handedOff = await runChat();

    await vi.waitFor(async () => expect(await handoffState(handedOff)).toBeTruthy(), {
      timeout: 15_000,
    });
    expect(await handoffState(leftAlone)).toBeUndefined();
  } finally {
    await client?.close();
    await daemon?.close();
    removeTempDirSync(cwd);
  }
});
