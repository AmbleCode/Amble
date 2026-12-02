import { expect, test, vi } from "vitest";
import { WorkspaceScriptPayloadSchema } from "@getpaseo/protocol/messages";
import type { PreviewClient } from "../startup";
import {
  defaultPreviewSet,
  PreviewSetSchema,
  previewProjectKey,
  testPreviewSet,
  upgradeDefaultPreviewSet,
} from "./model";
import { runPreviewTargets } from "./run";

function fixture(names = ["backend", "desktop", "mobile"]) {
  const scripts = names.map((scriptName, index) =>
    WorkspaceScriptPayloadSchema.parse({
      scriptName,
      type: "service",
      lifecycle: "stopped",
      health: "unhealthy",
      hostname: "localhost",
      port: 4000 + index,
    }),
  );
  const client = {
    listWorkspaceScripts: vi.fn(async () => ({ scripts })),
    startWorkspaceScript: vi.fn(async (_workspace: string, name: string) => {
      const script = scripts.find((entry) => entry.scriptName === name)!;
      script.lifecycle = "running";
      script.health = "healthy";
      return { terminalId: name };
    }),
    readProjectPreviewPlan: vi.fn(),
    writeProjectConfig: vi.fn(),
  } as unknown as PreviewClient;
  return {
    scripts,
    client,
    set: defaultPreviewSet(scripts)!,
    workspaceId: "workspace-a",
    onStatus: vi.fn(),
    onServiceStarted: vi.fn(),
    onServiceTerminalAvailable: vi.fn(),
    isActive: () => true,
    open: vi.fn(),
    multipleViewers: true,
  };
}

test("starts both app services and their companion once, then opens distinct viewports", async () => {
  const input = fixture();
  await runPreviewTargets(input);
  expect(input.client.startWorkspaceScript).toHaveBeenCalledTimes(3);
  expect(vi.mocked(input.client.startWorkspaceScript).mock.calls.map((call) => call[1])).toEqual([
    "backend",
    "desktop",
    "mobile",
  ]);
  expect(
    input.open.mock.calls.map(([target, , focus]) => [target.name, target.viewport.width, focus]),
  ).toEqual([
    ["Mobile", 390, false],
    ["Desktop", 1366, true],
  ]);
  expect(input.client.writeProjectConfig).not.toHaveBeenCalled();
  expect(input.onServiceTerminalAvailable.mock.calls).toEqual([
    ["backend"],
    ["desktop"],
    ["mobile"],
  ]);
});
test("two sizes of one app reuse a single service and keep both views", async () => {
  const input = fixture(["preview"]);
  await runPreviewTargets(input);
  expect(input.client.startWorkspaceScript).toHaveBeenCalledOnce();
  expect(input.open).toHaveBeenCalledTimes(2);
  await runPreviewTargets({ ...input, targetId: "mobile" });
  expect(input.client.startWorkspaceScript).toHaveBeenCalledOnce();
  expect(input.open.mock.lastCall?.[0].name).toBe("Mobile");
});
test("all requested loading views open before even the first service snapshot returns", async () => {
  const input = fixture();
  let finish!: () => void;
  vi.mocked(input.client.listWorkspaceScripts).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () =>
          resolve({
            requestId: "test-snapshot",
            workspaceId: input.workspaceId,
            scripts: input.scripts,
            error: null,
          });
      }),
  );
  const onStarting = vi.fn();
  const launch = runPreviewTargets({ ...input, onStarting });
  expect(onStarting.mock.calls.map(([target, , focus]) => [target.id, focus])).toEqual([
    ["mobile", false],
    ["desktop", true],
  ]);
  expect(input.client.startWorkspaceScript).not.toHaveBeenCalled();
  expect(input.open).not.toHaveBeenCalled();
  finish();
  await launch;
  expect(input.open).toHaveBeenCalledTimes(2);
});

test("mobile remains the app service beside AmbleCode's backend", () => {
  const input = fixture(["backend", "mobile"]);
  expect(defaultPreviewSet(input.scripts)?.targets.map((target) => target.scriptName)).toEqual([
    "mobile",
    "mobile",
  ]);
});

test("seeded test services have a Studio preview set with independent viewports", () => {
  const scripts = fixture([
    "backend-test",
    "mobile-test",
    "desktop-test",
    "desktop-test-2",
    "desktop-test-3",
  ]).scripts;
  expect(
    testPreviewSet(scripts)?.targets.map(({ scriptName, viewport }) => [scriptName, viewport]),
  ).toEqual([
    ["desktop-test", { mode: "fixed", width: 1366, height: 768 }],
    ["desktop-test-2", { mode: "fixed", width: 1366, height: 768 }],
    ["desktop-test-3", { mode: "fixed", width: 1366, height: 768 }],
    ["mobile-test", { mode: "fixed", width: 390, height: 844 }],
  ]);
  expect(testPreviewSet(fixture(["backend", "mobile"]).scripts)).toBeNull();
});
test("saved preview targets follow the renamed mobile service", () => {
  const prior = fixture(["backend", "preview", "desktop"]).set;
  const current = fixture(["backend", "mobile", "desktop"]).scripts;
  const renamed = upgradeDefaultPreviewSet(prior, current);
  expect(renamed.targets.find((target) => target.id === "mobile")?.scriptName).toBe("mobile");
  const custom = { ...prior, id: "custom", name: "My views" };
  expect(upgradeDefaultPreviewSet(custom, current)).toMatchObject({
    id: "custom",
    name: "My views",
    targets: [{ scriptName: "desktop" }, { scriptName: "mobile" }],
  });
});

test("saved test views open the renamed services inside Studio", async () => {
  const input = fixture(["backend-test", "mobile-test", "desktop-test", "desktop-test-2"]);
  const saved = PreviewSetSchema.parse({
    id: "test-views",
    name: "Test views",
    targets: [
      {
        id: "mobile",
        name: "Mobile",
        scriptName: "preview-test",
        viewport: { mode: "fixed", width: 390, height: 844 },
      },
      {
        id: "desktop",
        name: "Desktop",
        scriptName: "desktop-test",
        runtime: "desktop",
        viewport: { mode: "fixed", width: 1366, height: 768 },
      },
      {
        id: "desktop-2",
        name: "Desktop 2",
        scriptName: "desktop-test-2",
        runtime: "desktop",
        viewport: { mode: "fixed", width: 1440, height: 900 },
      },
    ],
  });
  const upgraded = upgradeDefaultPreviewSet(saved, input.scripts);
  expect(upgraded.targets.map(({ scriptName, runtime }) => [scriptName, runtime])).toEqual([
    ["mobile-test", undefined],
    ["desktop-test", "browser"],
    ["desktop-test-2", "browser"],
  ]);
  await runPreviewTargets({ ...input, set: upgraded });
  expect(input.client.startWorkspaceScript).toHaveBeenCalledTimes(4);
  expect(input.open.mock.calls.map(([target]) => target.id)).toEqual([
    "desktop",
    "desktop-2",
    "mobile",
  ]);
});
test("rejects missing services and unknown target IDs before starting anything", async () => {
  const input = fixture();
  input.set.targets[1].scriptName = "removed";
  await expect(runPreviewTargets(input)).rejects.toThrow("PREVIEW_CONFIG_INVALID");
  await expect(runPreviewTargets({ ...input, targetId: "unknown" })).rejects.toThrow(
    "PREVIEW_CONFIG_INVALID",
  );
  expect(input.client.listWorkspaceScripts).not.toHaveBeenCalled();
  expect(input.client.startWorkspaceScript).not.toHaveBeenCalled();
});
test("cancellation after a service starts prevents later starts and opening", async () => {
  const input = fixture();
  let active = true;
  input.onServiceStarted.mockImplementation(() => {
    active = false;
  });
  await runPreviewTargets({ ...input, isActive: () => active });
  expect(input.client.startWorkspaceScript).toHaveBeenCalledOnce();
  expect(input.open).not.toHaveBeenCalled();
});
test("a phone starts the browser services and presents the Mobile view", async () => {
  const input = fixture();
  await runPreviewTargets({ ...input, multipleViewers: false });
  expect(input.client.startWorkspaceScript).toHaveBeenCalledTimes(3);
  expect(input.open).toHaveBeenCalledOnce();
  expect(input.open.mock.lastCall?.[0].name).toBe("Mobile");
});

function nativeFixture() {
  const input = fixture(["preview", "desktop"]);
  input.scripts[1].type = "script";
  input.scripts[1].port = null;
  input.scripts[1].health = null;
  return { ...input, set: defaultPreviewSet(input.scripts)!, canLaunchDesktop: true };
}

test.each(["denied", "other workspace"])(
  "%s desktop snapshots never reveal cached terminals",
  async (mode) => {
    const input = nativeFixture();
    input.scripts[1].lifecycle = "running";
    input.scripts[1].terminalId = "cached-desktop-terminal";
    vi.mocked(input.client.listWorkspaceScripts).mockResolvedValue({
      scripts: input.scripts,
      error: mode === "denied" ? "Permission denied" : null,
      workspaceId: mode === "other workspace" ? "other-workspace" : input.workspaceId,
    } as Awaited<ReturnType<PreviewClient["listWorkspaceScripts"]>>);
    await expect(runPreviewTargets({ ...input, targetId: "desktop" })).rejects.toThrow(
      "PREVIEW_START_FAILED",
    );
    expect(input.onServiceTerminalAvailable).not.toHaveBeenCalled();
    expect(input.client.startWorkspaceScript).not.toHaveBeenCalled();
  },
);

test("running desktop commands reuse their terminal without restarting", async () => {
  const input = nativeFixture();
  input.scripts[1].lifecycle = "running";
  input.scripts[1].terminalId = "running-desktop-terminal";
  await runPreviewTargets({ ...input, targetId: "desktop" });
  expect(input.onServiceTerminalAvailable).toHaveBeenCalledExactlyOnceWith(
    "running-desktop-terminal",
  );
  expect(input.onServiceStarted).not.toHaveBeenCalled();
  expect(input.client.startWorkspaceScript).not.toHaveBeenCalled();
});

test("Amble runs the desktop command in its own window and opens only the Mobile browser view", async () => {
  const input = nativeFixture();
  expect(input.set.targets[0]).toMatchObject({ scriptName: "desktop", runtime: "desktop" });
  await runPreviewTargets(input);
  expect(vi.mocked(input.client.startWorkspaceScript).mock.calls.map((call) => call[1])).toEqual([
    "desktop",
    "preview",
  ]);
  expect(input.open).toHaveBeenCalledOnce();
  expect(input.open.mock.lastCall?.[0]).toMatchObject({ id: "mobile", scriptName: "preview" });
  expect(input.onServiceStarted).toHaveBeenCalledWith("desktop");
  await runPreviewTargets({ ...input, targetId: "desktop" });
  expect(input.client.startWorkspaceScript).toHaveBeenCalledTimes(2);
  expect(input.open).toHaveBeenCalledOnce();
});

test("a phone or remote browser opens the client without launching the host's desktop app", async () => {
  const input = nativeFixture();
  await runPreviewTargets({ ...input, canLaunchDesktop: false, multipleViewers: false });
  expect(input.client.startWorkspaceScript).toHaveBeenCalledExactlyOnceWith(
    "workspace-a",
    "preview",
  );
  expect(input.open.mock.lastCall?.[0].id).toBe("mobile");
  await expect(
    runPreviewTargets({ ...input, canLaunchDesktop: false, targetId: "desktop" }),
  ).rejects.toThrow("PREVIEW_CONFIG_INVALID");
  expect(input.client.startWorkspaceScript).toHaveBeenCalledOnce();
});

test("focusing the browser cannot cancel the desktop launch and leaving the workspace stops later views", async () => {
  const input = nativeFixture();
  let active = true;
  input.open.mockImplementation(() => {
    active = false;
  });
  await runPreviewTargets({ ...input, isActive: () => active });
  expect(input.client.startWorkspaceScript).toHaveBeenCalledWith("workspace-a", "desktop");
  const cancelled = nativeFixture();
  active = true;
  cancelled.onServiceStarted.mockImplementation(() => {
    active = false;
  });
  await runPreviewTargets({ ...cancelled, isActive: () => active });
  expect(cancelled.client.startWorkspaceScript).toHaveBeenCalledExactlyOnceWith(
    "workspace-a",
    "desktop",
  );
  expect(cancelled.open).not.toHaveBeenCalled();
});

test("native-only sets use command lifecycle without a browser or companion service", async () => {
  const input = nativeFixture();
  input.scripts.splice(0, 1);
  input.set = defaultPreviewSet(input.scripts)!;
  expect(input.set.targets).toHaveLength(1);
  await runPreviewTargets(input);
  expect(input.client.startWorkspaceScript).toHaveBeenCalledExactlyOnceWith(
    "workspace-a",
    "desktop",
  );
  expect(input.open).not.toHaveBeenCalled();
});

test("desktop launch rechecks the command type and does not start after cancellation", async () => {
  const input = nativeFixture();
  const response = { requestId: "request", workspaceId: "workspace-a", error: null };
  vi.mocked(input.client.listWorkspaceScripts).mockResolvedValue({ ...response, scripts: [] });
  await expect(runPreviewTargets({ ...input, targetId: "desktop" })).rejects.toThrow(
    "PREVIEW_CONFIG_INVALID",
  );
  vi.mocked(input.client.listWorkspaceScripts).mockResolvedValue({
    ...response,
    scripts: input.scripts.map((script) => ({ ...script, type: "service" })),
  });
  await expect(runPreviewTargets({ ...input, targetId: "desktop" })).rejects.toThrow(
    "PREVIEW_CONFIG_INVALID",
  );
  let active = true;
  vi.mocked(input.client.listWorkspaceScripts).mockImplementation(async () => {
    active = false;
    return { ...response, scripts: input.scripts };
  });
  await runPreviewTargets({ ...input, targetId: "desktop", isActive: () => active });
  expect(input.client.startWorkspaceScript).not.toHaveBeenCalled();
});

test("desktop start failures carry a diagnostic without disclosing host output", async () => {
  const input = nativeFixture();
  vi.mocked(input.client.startWorkspaceScript).mockResolvedValue({
    requestId: "request",
    workspaceId: "workspace-a",
    scriptName: "desktop",
    terminalId: null,
    error: "/private/host-detail",
  });
  await expect(runPreviewTargets({ ...input, targetId: "desktop" })).rejects.toThrow(
    "PREVIEW_START_FAILED: The desktop app could not start.",
  );
  expect(input.open).not.toHaveBeenCalled();
  expect(input.onServiceStarted).not.toHaveBeenCalled();
});

test("the generated legacy set upgrades to host/client views while custom choices remain intact", () => {
  const legacy = fixture(["preview"]).set;
  const input = nativeFixture();
  expect(upgradeDefaultPreviewSet(PreviewSetSchema.parse(legacy), input.scripts)).toEqual(
    input.set,
  );
  const renamed = { ...legacy, name: "My layouts" };
  expect(upgradeDefaultPreviewSet(renamed, input.scripts)).toBe(renamed);
  const resized = structuredClone(legacy);
  resized.targets[0].viewport = { mode: "fixed", width: 1280, height: 720 };
  expect(upgradeDefaultPreviewSet(resized, input.scripts)).toBe(resized);
  expect(upgradeDefaultPreviewSet(input.set, input.scripts)).toBe(input.set);
});
test("saved display settings are bounded and scoped without serializing host credentials", () => {
  const input = fixture();
  expect(PreviewSetSchema.safeParse({ ...input.set, credential: "secret" }).success).toBe(false);
  expect(
    PreviewSetSchema.safeParse({
      ...input.set,
      targets: [
        { ...input.set.targets[0], viewport: { mode: "fixed", width: 100000, height: 800 } },
      ],
    }).success,
  ).toBe(false);
  expect(
    PreviewSetSchema.safeParse({
      ...input.set,
      targets: [input.set.targets[0], input.set.targets[0]],
    }).success,
  ).toBe(false);
  expect(previewProjectKey("host:a", "project")).not.toBe(previewProjectKey("host", "a:project"));
});
