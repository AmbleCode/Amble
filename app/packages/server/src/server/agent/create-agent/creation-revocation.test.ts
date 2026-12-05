import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, expect, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createTestAgentClients } from "../../test-utils/fake-agent-client.js";
import { createProviderSnapshotManagerStub } from "../../test-utils/session-stubs.js";
import { AgentManager } from "../agent-manager.js";
import { AgentStorage } from "../agent-storage.js";
import { createAgentCommand } from "./create.js";
import {
  HostImageValidator,
  ImageInputError,
} from "../../../features/file-previews/image-input/index.js";

test.each(["invalid", "revoke", "source"])(
  "image validation prevents provider creation after %s",
  async (failure) => {
    const root = await mkdtemp(path.join(os.tmpdir(), "amble-image-create-"));
    const logger = createTestLogger();
    const storage = new AgentStorage(path.join(root, "agents"), logger);
    const source = new AbortController();
    let active = true;
    let checkedSignal: AbortSignal | undefined;
    const manager = new AgentManager({
      clients: createTestAgentClients(),
      registry: storage,
      logger,
      imageValidator: new HostImageValidator({
        validate: async (_images, signal) => {
          checkedSignal = signal;
          if (failure === "invalid") throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
          if (failure === "revoke") active = false;
          else source.abort();
        },
      }),
    });
    const created = vi.spyOn(manager, "createAgent");
    let failureCode = "IMAGE_ATTACHMENT_VALIDATION_CANCELED";
    if (failure === "invalid") failureCode = "IMAGE_ATTACHMENT_INVALID";
    else if (failure === "revoke") failureCode = "REVOKED";
    try {
      await expect(
        createAgentCommand(
          {
            agentManager: manager,
            agentStorage: storage,
            logger,
            providerSnapshotManager: createProviderSnapshotManagerStub().manager,
          },
          {
            kind: "session",
            config: { provider: "codex", cwd: root },
            workspaceId: "approved",
            initialPrompt: "Keep the complete draft",
            labels: {},
            provisionalTitle: null,
            firstAgentContext: {},
            images: [
              {
                data: "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==",
                mimeType: "image/png",
              },
            ],
            imageValidationSignal: source.signal,
            assertCanRun: () => {
              if (!active) throw new Error("REVOKED");
            },
            buildSessionConfig: async (config) => ({ sessionConfig: config }),
          },
        ),
      ).rejects.toThrow(failureCode);
      expect(created).not.toHaveBeenCalled();
      expect(manager.listAgents()).toHaveLength(0);
      if (failure === "source") expect(checkedSignal?.aborted).toBe(true);
    } finally {
      manager.prepareForShutdown();
      await manager.flushForShutdown();
      await storage.flush();
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("revocation during creation persists device ownership but prevents the late initial turn", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-revoke-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(path.join(root, "agents"), logger);
  const started = vi.fn();
  const manager = new AgentManager({
    clients: createTestAgentClients({ onStartTurn: started }),
    registry: storage,
    logger,
  });
  let active = true;
  const create = manager.createAgent.bind(manager);
  vi.spyOn(manager, "createAgent").mockImplementation(async (...args) => {
    const agent = await create(...args);
    // Revocation's live enumeration has already happened before create returns.
    active = false;
    return agent;
  });
  try {
    await expect(
      createAgentCommand(
        {
          agentManager: manager,
          agentStorage: storage,
          logger,
          providerSnapshotManager: createProviderSnapshotManagerStub().manager,
        },
        {
          kind: "session",
          config: { provider: "codex", cwd: root },
          workspaceId: "approved",
          owner: { kind: "device", principalId: "device-a" },
          assertCanRun: () => {
            if (!active) throw new Error("ACCESS_REVOKED");
          },
          initialPrompt: "Do not execute after revocation",
          labels: {},
          provisionalTitle: null,
          firstAgentContext: {},
          buildSessionConfig: async (config) => ({ sessionConfig: config }),
        },
      ),
    ).rejects.toThrow("ACCESS_REVOKED");
    expect(started).not.toHaveBeenCalled();
    await storage.flush();
    const reopened = new AgentStorage(path.join(root, "agents"), logger);
    expect((await reopened.listAll())[0]?.owner).toEqual({
      kind: "device",
      principalId: "device-a",
    });
    const agent = manager.listAgents()[0];
    await expect(
      manager.runAgent(agent.id, "late follow-up", {
        assertCanRun: () => {
          throw new Error("ACCESS_REVOKED");
        },
      }),
    ).rejects.toThrow();
    expect(started).not.toHaveBeenCalled();
  } finally {
    manager.prepareForShutdown();
    await Promise.all(manager.listAgents().map((agent) => manager.closeAgent(agent.id)));
    await manager.flushForShutdown();
    await storage.flush();
    await rm(root, { recursive: true, force: true });
  }
});
