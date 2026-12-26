// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { EventEmitter } from "node:events";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { AgentManager } from "../../agent/agent-manager.js";
import { ensureAgentLoaded } from "../../agent/agent-loading.js";
import { AgentStorage } from "../../agent/agent-storage.js";
import { createTestAgentClient } from "../../test-utils/fake-agent-client.js";
import type { SpeechToTextProvider } from "../../speech/speech-provider.js";
import type { TurnDetectionProvider } from "../../speech/turn-detection-provider.js";
import { buildVoiceModeSystemPrompt } from "../../voice-config.js";
import { VoiceSession } from "./voice-session.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const logger = createTestLogger();

class IdleSession extends EventEmitter {
  readonly requiredSampleRate = 16000;
  async connect(): Promise<void> {}
  appendPcm16(): void {}
  flush(): void {}
  reset(): void {}
  commit(): void {}
  clear(): void {}
  close(): void {}
}

test("a failed restore while disabling voice mode does not leave the voice prompt on the agent", async () => {
  const workdir = createTempDirSync("voice-mode-restore-", { cleanup: "manual" });
  onTestFinished(() => removeTempDirSync(workdir));
  const storage = new AgentStorage(join(workdir, "agents"), logger);
  let providerDropped = false;
  const manager = new AgentManager({
    clients: {
      codex: createTestAgentClient("codex", {
        beforeResumeSession: async () => {
          if (providerDropped) throw new Error("Provider session closed");
        },
      }),
    },
    registry: storage,
    logger,
    // Voice mode preapproves the daemon's speak tool, which needs the daemon MCP server.
    mcpBaseUrl: "http://127.0.0.1:6767/_internal/mcp/agents",
  });
  const agent = await manager.createAgent(
    { provider: "codex", cwd: workdir, systemPrompt: "Base instructions." },
    undefined,
    { workspaceId: undefined },
  );
  const voiceSession = new VoiceSession({
    host: {
      emit: () => {},
      loadAgent: (agentId) =>
        ensureAgentLoaded(agentId, {
          agentManager: manager,
          agentStorage: storage,
          logger,
        }),
      reloadAgentSession: (agentId, overrides) => manager.reloadAgentSession(agentId, overrides),
      rewriteClosedAgentConfig: (options) => manager.rewriteClosedAgentConfig(options),
      sendSpokenInput: async () => {},
      interruptAgentIfRunning: async () => {},
      hasActiveAgentRun: () => false,
    },
    logger,
    sessionId: "voice-restore-test",
    sttLanguage: "en",
    tts: null,
    stt: {
      id: "local",
      createSession: vi.fn(() => new IdleSession()),
    } as SpeechToTextProvider,
    voice: {
      turnDetection: {
        id: "local",
        createSession: vi.fn(() => new IdleSession()),
      } as unknown as TurnDetectionProvider,
    },
  });

  await voiceSession.handleSetVoiceMode(true, agent.id, "req-on");
  expect((await storage.get(agent.id))?.config?.systemPrompt).not.toBe("Base instructions.");

  providerDropped = true;
  await voiceSession.handleSetVoiceMode(false, agent.id, "req-off");

  const stored = await storage.get(agent.id);
  expect(stored?.config?.systemPrompt).toBe(
    buildVoiceModeSystemPrompt("Base instructions.", false),
  );
  expect(stored?.config?.toolPolicy).toBeUndefined();

  providerDropped = false;
  const reopened = await ensureAgentLoaded(agent.id, {
    agentManager: manager,
    agentStorage: storage,
    logger,
  });
  expect(reopened.config.systemPrompt).toBe(
    buildVoiceModeSystemPrompt("Base instructions.", false),
  );
});
