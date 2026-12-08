import { afterEach, expect, test, vi } from "vitest";
import { WorkspaceScriptPayloadSchema } from "@getpaseo/protocol/messages";
import {
  describePreviewConfig,
  prepareProjectPreview,
  savePreviewCommands,
  startProjectPreview,
  type PreviewClient,
  type PreviewConfigResult,
} from "./startup";
import { PreviewServiceStoppedError } from "./launch-error";

test("recognizes AmbleCode's mobile service during preview setup", () => {
  expect(
    describePreviewConfig({
      ...result,
      config: {
        scripts: {
          backend: { type: "service", command: "npm run backend", port: 6768 },
          mobile: { type: "service", command: "npm run mobile", port: 8081 },
        },
      },
    }).initialName,
  ).toBe("mobile");
});

const result: PreviewConfigResult = {
  ok: true,
  requestId: "read",
  repoRoot: "/project",
  revision: null,
  config: { worktree: { setup: ["npm ci"] }, customSetting: true },
};
const draft = {
  command: "npm run dev",
  port: "5173",
  backend: "npm run dev:server",
  backendPort: "8788",
};
afterEach(() => vi.useRealTimers());
function client(): PreviewClient {
  return {
    readProjectPreviewPlan: vi.fn(),
    writeProjectConfig: vi.fn().mockResolvedValue({ ok: true }),
    listWorkspaceScripts: vi.fn(),
    startWorkspaceScript: vi.fn().mockResolvedValue({}),
  };
}
function service(scriptName: string, lifecycle = "running", health = "healthy") {
  return WorkspaceScriptPayloadSchema.parse({
    scriptName,
    lifecycle,
    health,
    hostname: "localhost",
    port: scriptName === "preview" ? 5173 : 8788,
  });
}

test.each(["new", "running", "late terminal"])(
  "reveals only the frontend terminal before readiness (%s) and does not refocus on every poll",
  async (mode) => {
    vi.useFakeTimers();
    const host = client();
    let healthy = false;
    let snapshot = 0;
    vi.mocked(host.listWorkspaceScripts).mockImplementation(async () => ({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [
        {
          ...service("backend", mode === "new" && snapshot === 0 ? "stopped" : "running"),
          terminalId: "backend-terminal",
        },
        {
          ...service(
            "preview",
            mode === "new" && snapshot === 0 ? "stopped" : "running",
            healthy ? "healthy" : "unhealthy",
          ),
          terminalId: snapshot++ === 0 && mode !== "running" ? null : "frontend-terminal",
        },
      ],
    }));
    vi.mocked(host.startWorkspaceScript).mockImplementation(async (_workspaceId, scriptName) => ({
      requestId: "start",
      workspaceId: "w",
      scriptName,
      terminalId: scriptName === "preview" ? "frontend-terminal" : "backend-terminal",
      error: null,
    }));
    const reveal = vi.fn();
    const serviceTerminals = vi.fn();
    const started = vi.fn();
    const ready = vi.fn();
    const launch = startProjectPreview({
      client: host,
      workspaceId: "w",
      scriptName: "preview",
      isActive: () => true,
      onStatus: vi.fn(),
      onServiceStarted: started,
      onPreviewTerminalAvailable: reveal,
      onServiceTerminalAvailable: serviceTerminals,
    }).then(ready);
    await vi.advanceTimersByTimeAsync(1500);
    expect(reveal.mock.calls).toEqual([["frontend-terminal"]]);
    expect(serviceTerminals.mock.calls).toEqual([["backend-terminal"], ["frontend-terminal"]]);
    expect(ready).not.toHaveBeenCalled();
    if (mode === "new") {
      expect(started.mock.calls).toEqual([["backend-terminal"], ["frontend-terminal"]]);
    } else expect(host.startWorkspaceScript).not.toHaveBeenCalled();
    healthy = true;
    await vi.advanceTimersByTimeAsync(750);
    await launch;
    expect(ready).toHaveBeenCalledWith(expect.objectContaining({ scriptName: "preview" }));
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(serviceTerminals).toHaveBeenCalledTimes(2);
  },
);

test("a terminal received after cancellation cannot change the selected workspace", async () => {
  const host = client();
  let active = true;
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    workspaceId: "w",
    error: null,
    scripts: [service("preview", "stopped")],
  });
  vi.mocked(host.startWorkspaceScript).mockImplementation(async () => {
    active = false;
    return {
      requestId: "start",
      workspaceId: "w",
      scriptName: "preview",
      terminalId: "old-terminal",
      error: null,
    };
  });
  const reveal = vi.fn();
  await startProjectPreview({
    client: host,
    workspaceId: "w",
    scriptName: "preview",
    isActive: () => active,
    onStatus: vi.fn(),
    onPreviewTerminalAvailable: reveal,
    onServiceTerminalAvailable: reveal,
  });
  expect(reveal).not.toHaveBeenCalled();
});

test("denied script access never reveals cached terminals", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    workspaceId: "w",
    error: "Permission denied",
    scripts: [{ ...service("preview"), terminalId: "cached-terminal" }],
  });
  const reveal = vi.fn();
  await expect(
    startProjectPreview({
      client: host,
      workspaceId: "w",
      scriptName: "preview",
      isActive: () => true,
      onStatus: vi.fn(),
      onPreviewTerminalAvailable: reveal,
      onServiceTerminalAvailable: reveal,
    }),
  ).rejects.toThrow("PREVIEW_LIST_FAILED");
  expect(reveal).not.toHaveBeenCalled();
});

test("another workspace's service snapshot never reveals cached terminals", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    workspaceId: "other-workspace",
    error: null,
    scripts: [{ ...service("preview"), terminalId: "other-terminal" }],
  });
  const reveal = vi.fn();
  await expect(
    startProjectPreview({
      client: host,
      workspaceId: "w",
      scriptName: "preview",
      isActive: () => true,
      onStatus: vi.fn(),
      onServiceTerminalAvailable: reveal,
    }),
  ).rejects.toThrow("PREVIEW_LIST_FAILED");
  expect(reveal).not.toHaveBeenCalled();
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
});

test("late companion terminal IDs are revealed once and unrelated services remain alone", async () => {
  vi.useFakeTimers();
  const host = client();
  let healthy = false;
  let snapshot = 0;
  vi.mocked(host.listWorkspaceScripts).mockImplementation(async () => ({
    requestId: "list",
    workspaceId: "w",
    error: null,
    scripts: [
      { ...service("backend"), terminalId: snapshot++ === 0 ? null : "backend-late" },
      {
        ...service("preview", "running", healthy ? "healthy" : "unhealthy"),
        terminalId: "frontend",
      },
      { ...service("unrelated"), terminalId: "unrelated-terminal" },
    ],
  }));
  const reveal = vi.fn();
  const launch = startProjectPreview({
    client: host,
    workspaceId: "w",
    scriptName: "preview",
    isActive: () => true,
    onStatus: vi.fn(),
    onServiceTerminalAvailable: reveal,
  });
  await vi.advanceTimersByTimeAsync(1500);
  expect(reveal.mock.calls).toEqual([["frontend"], ["backend-late"]]);
  healthy = true;
  await vi.advanceTimersByTimeAsync(750);
  await launch;
  expect(reveal).toHaveBeenCalledTimes(2);
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
});

test("a readiness response after cancellation cannot reveal a terminal or open the app", async () => {
  const host = client();
  let active = true;
  vi.mocked(host.listWorkspaceScripts)
    .mockResolvedValueOnce({
      requestId: "list",
      workspaceId: "w",
      error: null,
      scripts: [{ ...service("preview"), terminalId: null }],
    })
    .mockImplementationOnce(async () => {
      active = false;
      return {
        requestId: "list",
        workspaceId: "w",
        error: null,
        scripts: [{ ...service("preview"), terminalId: "old-terminal" }],
      };
    });
  const reveal = vi.fn();
  const onStatus = vi.fn();
  expect(
    await startProjectPreview({
      client: host,
      workspaceId: "w",
      scriptName: "preview",
      isActive: () => active,
      onStatus,
      onPreviewTerminalAvailable: reveal,
      onServiceTerminalAvailable: reveal,
    }),
  ).toBeNull();
  expect(reveal).not.toHaveBeenCalled();
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
  expect(host.listWorkspaceScripts).toHaveBeenCalledTimes(2);
  expect(onStatus.mock.calls).toEqual([["Waiting for app services to respond..."]]);
});

test("saves reviewed frontend/backend commands through the revision owner and preserves other config", async () => {
  const host = client();
  await savePreviewCommands(host, "/project", result, draft);
  expect(host.writeProjectConfig).toHaveBeenCalledWith({
    repoRoot: "/project",
    expectedRevision: null,
    config: {
      ...result.config,
      scripts: {
        preview: { type: "service", command: "npm run dev", port: 5173 },
        backend: { type: "service", command: "npm run dev:server", port: 8788 },
      },
    },
  });
});

test("prepares a project from the host preview plan before startup", async () => {
  const host = client();
  vi.mocked(host.readProjectPreviewPlan).mockResolvedValue({
    ok: true,
    requestId: "plan",
    repoRoot: "/project",
    revision: null,
    config: null,
    previewPlan: {
      status: "ready",
      scripts: {
        preview: {
          type: "service",
          command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
          port: 5173,
        },
        backend: {
          type: "service",
          command: "npm run dev:server",
        },
      },
    },
  });
  const onStatus = vi.fn();
  await expect(
    prepareProjectPreview({
      client: host,
      repoRoot: "/project",
      isActive: () => true,
      onStatus,
    }),
  ).resolves.toEqual({ scriptName: "preview" });
  expect(onStatus).toHaveBeenCalledWith("Preparing directory for mobile development...");
  expect(host.writeProjectConfig).toHaveBeenCalledWith({
    repoRoot: "/project",
    expectedRevision: null,
    config: {
      scripts: {
        preview: {
          type: "service",
          command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
          port: 5173,
        },
        backend: { type: "service", command: "npm run dev:server" },
      },
    },
  });
});

test("does not rewrite a project that already has a mobile app service", async () => {
  const host = client();
  await expect(
    prepareProjectPreview({
      client: host,
      repoRoot: "/project",
      scripts: [service("frontend")],
      isActive: () => true,
      onStatus: vi.fn(),
    }),
  ).resolves.toEqual({ scriptName: "frontend" });
  expect(host.readProjectPreviewPlan).not.toHaveBeenCalled();
  expect(host.writeProjectConfig).not.toHaveBeenCalled();
});

test("requires project setup when preview planning cannot produce an app service", async () => {
  const host = client();
  vi.mocked(host.readProjectPreviewPlan).mockResolvedValue({
    ok: true,
    requestId: "plan",
    repoRoot: "/project",
    revision: null,
    config: null,
    previewPlan: { status: "manual", reason: "Review project" },
  });
  await expect(
    prepareProjectPreview({
      client: host,
      repoRoot: "/project",
      isActive: () => true,
      onStatus: vi.fn(),
    }),
  ).rejects.toThrow("PREVIEW_CONFIG_INVALID");
  expect(host.writeProjectConfig).not.toHaveBeenCalled();
});

test("rejects colliding ports and stale saves before any service launch", async () => {
  const host = client();
  await expect(
    savePreviewCommands(host, "/project", result, { ...draft, backendPort: "5173" }),
  ).rejects.toThrow("distinct ports");
  expect(host.writeProjectConfig).not.toHaveBeenCalled();
  vi.mocked(host.writeProjectConfig).mockResolvedValueOnce({
    ok: false,
    error: { code: "stale_project_config", currentRevision: null },
  } as Awaited<ReturnType<PreviewClient["writeProjectConfig"]>>);
  await expect(savePreviewCommands(host, "/project", result, draft)).rejects.toThrow(
    "stale_project_config",
  );
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
});

test("starts backend before frontend and reuses already running services", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts)
    .mockResolvedValueOnce({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [service("backend", "stopped"), service("preview", "stopped")],
    })
    .mockResolvedValue({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [service("backend"), service("preview")],
    });
  const launch = {
    client: host,
    workspaceId: "w",
    scriptName: "preview",
    isActive: () => true,
    onStatus: vi.fn(),
  };
  expect((await startProjectPreview(launch))?.scriptName).toBe("preview");
  expect(vi.mocked(host.startWorkspaceScript).mock.calls).toEqual([
    ["w", "backend"],
    ["w", "preview"],
  ]);
  vi.mocked(host.startWorkspaceScript).mockClear();
  await startProjectPreview(launch);
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
});

test("desktop-test starts its seeded backend before opening the app", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts)
    .mockResolvedValueOnce({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [service("backend-test", "stopped"), service("desktop-test", "stopped")],
    })
    .mockResolvedValue({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [service("backend-test"), service("desktop-test")],
    });
  expect(
    (
      await startProjectPreview({
        client: host,
        workspaceId: "w",
        scriptName: "desktop-test",
        isActive: () => true,
        onStatus: vi.fn(),
      })
    )?.scriptName,
  ).toBe("desktop-test");
  expect(vi.mocked(host.startWorkspaceScript).mock.calls).toEqual([
    ["w", "backend-test"],
    ["w", "desktop-test"],
  ]);
});

test("rejects a missing preview before starting any companion service", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: null,
    workspaceId: "w",
    scripts: [service("backend", "stopped")],
  });
  await expect(
    startProjectPreview({
      client: host,
      workspaceId: "w",
      scriptName: "preview",
      isActive: () => true,
      onStatus: vi.fn(),
    }),
  ).rejects.toThrow("PREVIEW_CONFIG_INVALID");
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
});

test("starts a configured auto-port service and returns the host-assigned port", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts)
    .mockResolvedValueOnce({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [{ ...service("preview", "stopped"), port: null }],
    })
    .mockResolvedValue({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [{ ...service("preview"), port: 49152 }],
    });
  const preview = await startProjectPreview({
    client: host,
    workspaceId: "w",
    scriptName: "preview",
    isActive: () => true,
    onStatus: vi.fn(),
  });
  expect(preview?.port).toBe(49152);
  expect(host.startWorkspaceScript).toHaveBeenCalledExactlyOnceWith("w", "preview");
});

test("rejects an invalid explicit port before starting companions", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: null,
    workspaceId: "w",
    scripts: [service("backend", "stopped"), { ...service("preview", "stopped"), port: 65536 }],
  });
  await expect(
    startProjectPreview({
      client: host,
      workspaceId: "w",
      scriptName: "preview",
      isActive: () => true,
      onStatus: vi.fn(),
    }),
  ).rejects.toThrow("PREVIEW_CONFIG_INVALID");
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
});

test("refuses a per-client app instead of silently sharing one backend", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: null,
    workspaceId: "w",
    scripts: [{ ...service("preview", "stopped"), backendMode: "per-client" }],
  });
  await expect(
    startProjectPreview({
      client: host,
      workspaceId: "w",
      scriptName: "preview",
      isActive: () => true,
      onStatus: vi.fn(),
    }),
  ).rejects.toThrow("PREVIEW_INSTANCE_UNSUPPORTED");
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
});

test("waits for a usable preview port even after health becomes ready", async () => {
  vi.useFakeTimers();
  const host = client();
  vi.mocked(host.listWorkspaceScripts)
    .mockResolvedValueOnce({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [{ ...service("preview", "stopped"), port: null }],
    })
    .mockResolvedValueOnce({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [{ ...service("preview"), port: null }],
    })
    .mockResolvedValue({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [{ ...service("preview"), port: 49152 }],
    });
  const launch = startProjectPreview({
    client: host,
    workspaceId: "w",
    scriptName: "preview",
    isActive: () => true,
    onStatus: vi.fn(),
  });
  await vi.advanceTimersByTimeAsync(750);
  expect((await launch)?.port).toBe(49152);
  expect(host.listWorkspaceScripts).toHaveBeenCalledTimes(3);
});

test("reports a failed frontend immediately while its backend is still warming up", async () => {
  vi.useFakeTimers();
  const host = client();
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: null,
    workspaceId: "w",
    scripts: [service("backend", "running", "unhealthy"), service("preview", "stopped")],
  });
  const outcome = startProjectPreview({
    client: host,
    workspaceId: "w",
    scriptName: "preview",
    isActive: () => true,
    onStatus: vi.fn(),
  }).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await outcome).toEqual(
    expect.objectContaining({ message: expect.stringContaining("PREVIEW_START_FAILED") }),
  );
  expect(host.listWorkspaceScripts).toHaveBeenCalledTimes(2);
});

test("cancellation during a start suppresses later starts and status updates", async () => {
  const host = client();
  let active = true;
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: null,
    workspaceId: "w",
    scripts: [service("preview", "stopped")],
  });
  vi.mocked(host.startWorkspaceScript).mockImplementation(async () => {
    active = false;
    return {
      requestId: "start",
      workspaceId: "w",
      scriptName: "preview",
      terminalId: null,
      error: null,
    };
  });
  const onStatus = vi.fn();
  expect(
    await startProjectPreview({
      client: host,
      workspaceId: "w",
      scriptName: "preview",
      isActive: () => active,
      onStatus,
    }),
  ).toBeNull();
  expect(onStatus.mock.calls).toEqual([["Starting preview..."]]);
  expect(host.listWorkspaceScripts).toHaveBeenCalledTimes(1);
});

test("does not expose host error contents in preview launch errors", async () => {
  const host = client();
  const secret = "C:/private/.env TOKEN=do-not-display";
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: secret,
    workspaceId: "w",
    scripts: [],
  });
  const launch = {
    client: host,
    workspaceId: "w",
    scriptName: "preview",
    isActive: () => true,
    onStatus: vi.fn(),
  };
  await expect(startProjectPreview(launch)).rejects.toThrow(
    "PREVIEW_LIST_FAILED: Unable to read app services. Reconnect to the host and retry.",
  );
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: null,
    workspaceId: "w",
    scripts: [service("preview", "stopped")],
  });
  vi.mocked(host.startWorkspaceScript).mockResolvedValue({
    requestId: "start",
    workspaceId: "w",
    scriptName: "preview",
    terminalId: null,
    error: secret,
  });
  await expect(startProjectPreview(launch)).rejects.toThrow(
    "PREVIEW_START_FAILED: Unable to start an app service. Check its start command and dependencies.",
  );
  vi.mocked(host.startWorkspaceScript).mockRejectedValue(new Error(secret));
  await expect(startProjectPreview(launch)).rejects.toThrow(
    "PREVIEW_START_FAILED: Unable to start an app service. Check its start command and dependencies.",
  );
  vi.mocked(host.listWorkspaceScripts).mockRejectedValue(new Error(secret));
  await expect(startProjectPreview(launch)).rejects.toThrow(
    "PREVIEW_LIST_FAILED: Unable to read app services. Reconnect to the host and retry.",
  );
});

test("does not show a healthy frontend as full-stack ready after backend failure or project disposal", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: null,
    workspaceId: "w",
    scripts: [service("backend", "stopped"), service("preview")],
  });
  const launch = {
    client: host,
    workspaceId: "w",
    scriptName: "preview",
    isActive: () => true,
    onStatus: vi.fn(),
  };
  await expect(startProjectPreview(launch)).rejects.toThrow("backend stopped");
  vi.mocked(host.startWorkspaceScript).mockClear();
  expect(await startProjectPreview({ ...launch, isActive: () => false })).toBeNull();
  expect(host.startWorkspaceScript).not.toHaveBeenCalled();
});

test("projects an observed service exit with its script name and bounded host diagnostics", async () => {
  const host = client();
  vi.mocked(host.listWorkspaceScripts)
    .mockResolvedValueOnce({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [service("preview", "stopped")],
    })
    .mockResolvedValueOnce({
      requestId: "list",
      error: null,
      workspaceId: "w",
      scripts: [
        { ...service("preview", "stopped"), exitCode: 7, outputTail: "EADDRINUSE: port 5173" },
      ],
    });
  vi.mocked(host.startWorkspaceScript).mockResolvedValue({
    requestId: "start",
    workspaceId: "w",
    scriptName: "preview",
    terminalId: "terminal-1",
    error: null,
  });
  await expect(
    startProjectPreview({
      client: host,
      workspaceId: "w",
      scriptName: "preview",
      isActive: () => true,
      onStatus: vi.fn(),
    }),
  ).rejects.toMatchObject({
    name: "PreviewServiceStoppedError",
    code: "PREVIEW_START_FAILED",
    scriptName: "preview",
    exitCode: 7,
  } satisfies Partial<PreviewServiceStoppedError>);
});

test("a slow server keeps being polled, reports it after 30 seconds and stops only on exit", async () => {
  vi.useFakeTimers();
  const host = client();
  const onStatus = vi.fn();
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: null,
    workspaceId: "w",
    scripts: [service("preview", "running", "unhealthy")],
  });
  const outcome = startProjectPreview({
    client: host,
    workspaceId: "w",
    scriptName: "preview",
    isActive: () => true,
    onStatus,
  }).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(29_000);
  expect(onStatus).not.toHaveBeenCalledWith("Still waiting for the server to load up...");
  await vi.advanceTimersByTimeAsync(300_000);
  expect(
    onStatus.mock.calls.filter(([status]) => (status as string).startsWith("Still waiting")),
  ).toHaveLength(1);
  vi.mocked(host.listWorkspaceScripts).mockResolvedValue({
    requestId: "list",
    error: null,
    workspaceId: "w",
    scripts: [service("preview", "stopped")],
  });
  await vi.advanceTimersByTimeAsync(1_500);
  expect(await outcome).toEqual(
    expect.objectContaining({ message: expect.stringContaining("PREVIEW_START_FAILED") }),
  );
});
