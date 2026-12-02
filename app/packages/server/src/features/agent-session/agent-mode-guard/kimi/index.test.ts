import { afterEach, describe, expect, test, vi } from "vitest";

import {
  ACPAgentSession,
  type SpawnedACPProcess,
} from "../../../../server/agent/providers/acp-agent.js";
import { buildProviderRegistry } from "../../../../server/agent/provider-registry.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { KimiACPAgentClient } from "./index.js";

// kimi-code runs a session in the `default_permission_mode` of its own config.toml while
// session/new and session/load report "default", so the shown mode must be written to it.
describe("KimiACPAgentClient permission mode confirmation", () => {
  const modes = {
    availableModes: [
      { id: "default", name: "Default" },
      { id: "yolo", name: "YOLO" },
    ],
    currentModeId: "default",
  };

  function stubSessionProcess(
    setSessionMode: (params: unknown) => Promise<unknown>,
    advertised: typeof modes | null = modes,
  ) {
    const kill = vi.fn();
    vi.spyOn(
      ACPAgentSession.prototype as unknown as { spawnProcess(): Promise<SpawnedACPProcess> },
      "spawnProcess",
    ).mockImplementation(async function (this: object) {
      const connection = {
        newSession: vi.fn().mockResolvedValue({ sessionId: "session-1", modes: advertised }),
        loadSession: vi.fn().mockResolvedValue({ modes: advertised }),
        setSessionMode,
      };
      const child = { kill, exitCode: 0, signalCode: null, once: vi.fn() };
      Object.assign(this, { child, connection });
      return {
        child,
        connection,
        initialize: { agentCapabilities: { loadSession: true } },
      } as unknown as SpawnedACPProcess;
    });
    return { kill };
  }

  const client = () =>
    new KimiACPAgentClient({
      logger: createTestLogger(),
      command: ["kimi", "acp"],
      providerId: "kimi",
      label: "Kimi Code CLI",
    });
  const base = { provider: "acp", cwd: "/tmp/acp-kimi-mode" } as const;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test.each([
    ["the person picked the mode Kimi already reports", "default"],
    ["no mode was picked", undefined],
  ])("writes the reported mode to a new session when %s", async (_name, modeId) => {
    const setSessionMode = vi.fn().mockResolvedValue({});
    stubSessionProcess(setSessionMode);

    const session = await client().createSession({ ...base, modeId });

    expect(setSessionMode).toHaveBeenCalledWith({ sessionId: "session-1", modeId: "default" });
    await session.close();
  });

  test("writes the mode again when a saved session is resumed", async () => {
    const setSessionMode = vi.fn().mockResolvedValue({});
    stubSessionProcess(setSessionMode);

    const session = await client().resumeSession(
      { provider: "acp", sessionId: "session-1", metadata: { ...base, modeId: "default" } },
      undefined,
    );

    expect(setSessionMode).toHaveBeenCalledWith({ sessionId: "session-1", modeId: "default" });
    await session.close();
  });

  test("starts a session when Kimi offers no modes", async () => {
    const setSessionMode = vi.fn().mockResolvedValue({});
    stubSessionProcess(setSessionMode, null);

    const session = await client().createSession({ ...base, modeId: "default" });

    expect(setSessionMode).not.toHaveBeenCalled();
    await session.close();
  });

  test("does not start a session whose mode Kimi refuses to confirm", async () => {
    stubSessionProcess(vi.fn().mockRejectedValue({ code: -32603, message: "mode refused" }));
    const close = vi.spyOn(ACPAgentSession.prototype, "close");

    await expect(client().createSession({ ...base, modeId: "default" })).rejects.toThrow(
      /ACP_MODE_UNCONFIRMED/,
    );
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("Kimi wiring", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("the provider registry builds the client that confirms the mode", async () => {
    const reached = vi
      .spyOn(KimiACPAgentClient.prototype, "createSession")
      .mockRejectedValue(new Error("reached the confirming client"));
    const registry = buildProviderRegistry(createTestLogger(), {
      providerOverrides: {
        kimi: { extends: "acp", label: "Kimi Code CLI", command: ["kimi", "acp"] },
      },
    });

    await expect(
      registry.kimi!.createClient(createTestLogger()).createSession({
        provider: "kimi",
        cwd: "/tmp/acp-kimi-wiring",
      }),
    ).rejects.toThrow("reached the confirming client");
    expect(reached).toHaveBeenCalledTimes(1);
  });
});
