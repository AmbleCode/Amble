import { afterEach, expect, test, vi } from "vitest";
import type { AgentWorkflowAccess } from "../../agent-session/agent-workflow-discovery/index.js";
import {
  createNativeViewerAuthorization,
  createNativeWorkspaceHost,
  type NativeWorkspaceDriver,
} from "../native-app-preview/index.js";
import { NativeInputRefused } from "../native-app-preview/interaction.js";
import type { PaseoToolDefinition, AmbleToolResult } from "../../../server/agent/tools/types.js";
import {
  connectAgentPreviewLifecycle,
  createAgentPreviewService,
  previewReason,
} from "./service.js";
import { registerAgentPreviewTools } from "./tools.js";

type Grant = "none" | "view" | "control";
type Launch = Parameters<NativeWorkspaceDriver["launch"]>[0];
type Running = Awaited<ReturnType<NativeWorkspaceDriver["launch"]>>;

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/** A device that records what reaches it through the real preview channel. */
function fakeDevice(options: { viewOnly?: boolean } = {}) {
  const inputs: unknown[] = [];
  const stops = vi.fn(async () => {});
  const state = {
    inputError: undefined as Error | undefined,
    launchError: undefined as Error | undefined,
    size: { width: 320, height: 640 },
  };
  const launch = vi.fn(async (_input: Launch): Promise<Running> => {
    if (state.launchError) throw state.launchError;
    const lease = new AbortController();
    return {
      ...(options.viewOnly ? { viewOnly: true } : {}),
      viewport: { width: 320, height: 640 },
      leaseSignal: lease.signal,
      capture: async ({ session, request }) => {
        if (request.width !== state.size.width || request.height !== state.size.height)
          throw new Error("ANDROID_INTERACTION_FRAME_INVALID");
        return session.authorizeFrame({ ...request, codec: "png", bytes: new Uint8Array([1, 2]) });
      },
      describe: async () => ({
        width: 320,
        height: 640,
        truncated: false,
        elements: [
          {
            ref: 0,
            role: "Button",
            label: "Go",
            x: 160,
            y: 320,
            width: 100,
            height: 40,
            enabled: true,
            interactive: true,
          },
        ],
      }),
      input: async ({ session, envelope }) => {
        const input = session.sendInput(envelope);
        if (state.inputError) throw state.inputError;
        inputs.push(input);
      },
      async stop() {
        await stops();
        lease.abort();
      },
    };
  });
  const driver: NativeWorkspaceDriver = {
    inspect: async () => ({
      targets: [
        { id: "android", platform: "android", label: "Android", variants: ["debug"], schemes: [] },
      ],
      requirements: [],
      setupRequired: false,
    }),
    launch,
  };
  return { driver, launch, inputs, stops, state };
}

function setup(
  input: { principalId?: string; grant?: Grant; viewOnly?: boolean; agents?: string[] } = {},
) {
  const device = fakeDevice({ viewOnly: input.viewOnly });
  const state = {
    grant: input.grant ?? ("control" as Grant),
    enabled: true,
    listed: true,
    connected: true,
    accessWorkspace: "a",
  };
  const workspaces = new Map(
    ["a", "b"].map((id) => [id, { workspaceId: id, projectId: id, cwd: `C:/projects/${id}` }]),
  );
  const host = createNativeWorkspaceHost({
    canonicalRoot: async (root) => root,
    projects: { get: async (id: string) => ({ projectId: id }) } as never,
    workspaces: { get: async (id: string) => workspaces.get(id) } as never,
    driver: device.driver,
    authorizeViewer: createNativeViewerAuthorization({
      ownerNativeGrant: (_principal, scope) =>
        state.grant === "control" || (state.grant === "view" && scope.grant === "view"),
      allowsNative: () => false,
    }),
  });
  const logger = { warn: vi.fn() };
  const turn = { id: "turn-1" as string | null };
  const service = createAgentPreviewService({
    turnId: () => turn.id,
    logger,
    previews: host,
    enabled: () => state.enabled,
    decide: () =>
      state.listed ? { allowed: true } : { allowed: false, message: "Not on the owner's list." },
    resolveAccess: async (agentId): Promise<AgentWorkflowAccess | null> =>
      state.connected
        ? {
            agentId,
            principalId: input.principalId ?? "owner",
            workspaceId: state.accessWorkspace,
            projectId: state.accessWorkspace,
            cwd: `C:/projects/${state.accessWorkspace}`,
            scopeId: "scope",
            current: () => state.connected,
            authorize: async () => state.connected,
          }
        : null,
    listServices: async () => [
      {
        scriptName: "web",
        type: "service",
        lifecycle: "running",
        proxyUrl: "http://web.localhost:1",
      },
      { scriptName: "lint", type: "script", lifecycle: "running" },
    ],
  });
  cleanups.push(async () => {
    await service.dispose();
    await host.dispose();
  });

  function toolsFor(agentId: string, workspaceId = "a") {
    const tools = new Map<string, PaseoToolDefinition["handler"]>();
    registerAgentPreviewTools(
      { callerAgentId: agentId, agentSchemas: true },
      service,
      (name, _config, handler) => tools.set(name, handler),
      () => ({ id: agentId, workspaceId }),
    );
    return {
      names: [...tools.keys()],
      call: (name: string, args: object = {}): Promise<AmbleToolResult> =>
        tools.get(name)!(args, {}),
    };
  }
  const agent = toolsFor("agent-one");

  async function launched(preview: string) {
    await vi.waitFor(async () => {
      const listed = data(await agent.call("preview_list")) as {
        previews: Array<{ preview: string; phase: string }>;
      };
      expect(listed.previews.find((item) => item.preview === preview)?.phase).toBe("launched");
    });
  }

  async function startMine(): Promise<string> {
    const result = await agent.call("preview_start", { targetId: "android" });
    expect(result.isError).toBeUndefined();
    const { preview } = data(result) as { preview: string };
    await launched(preview);
    return preview;
  }

  /** A person's preview, opened the way their client's control session opens it. */
  async function startPersons() {
    const owner = new AbortController();
    const control = await host.factory.open({
      workspaceId: "a",
      signal: owner.signal,
      authorized: async () => true,
    });
    await control.request({ kind: "start", targetId: "android" });
    await launched("default");
    return control;
  }

  return {
    device,
    state,
    host,
    logger,
    turn,
    service,
    agent,
    toolsFor,
    launched,
    startMine,
    startPersons,
  };
}

const data = (result: AmbleToolResult) => result.structuredContent as Record<string, unknown>;
const errorCode = async (result: Promise<AmbleToolResult>) => {
  const value = await result;
  expect(value.isError).toBe(true);
  return data(value).code;
};

test("registers only for a bound agent caller with a service", () => {
  const f = setup();
  expect(f.agent.names).toEqual([
    "preview_list",
    "preview_start",
    "preview_stop",
    "preview_screenshot",
    "preview_elements",
    "preview_tap",
    "preview_swipe",
    "preview_type",
    "preview_press_button",
    "preview_rotate",
    "preview_logs",
  ]);
  const register = vi.fn();
  const caller = () => null;
  registerAgentPreviewTools({ agentSchemas: false }, f.service, register, caller);
  registerAgentPreviewTools(
    { callerAgentId: "a", agentSchemas: true, voiceOnly: true },
    f.service,
    register,
    caller,
  );
  registerAgentPreviewTools(
    { callerAgentId: "a", agentSchemas: true },
    undefined,
    register,
    caller,
  );
  expect(register).not.toHaveBeenCalled();
});

test("an agent starts, sees, drives, reads and stops its own preview", async () => {
  const f = setup();
  const available = data(await f.agent.call("preview_list", { includeAvailable: true }));
  expect(available).toMatchObject({
    previews: [],
    available: [{ id: "android", platform: "android" }],
    webPreviews: [{ scriptName: "web", url: "http://web.localhost:1" }],
  });
  expect(available.webPreviews).toHaveLength(1);

  const preview = await f.startMine();
  expect(data(await f.agent.call("preview_list"))).toMatchObject({
    previews: [
      {
        preview,
        targetId: "android",
        screen: { width: 320, height: 640 },
        startedByYou: true,
        canControl: true,
      },
    ],
  });

  const shot = await f.agent.call("preview_screenshot", { preview });
  expect(shot.content).toEqual([
    { type: "text", text: "Screen is 320x640 pixels." },
    { type: "image", data: "AQI=", mimeType: "image/png" },
  ]);

  await f.agent.call("preview_tap", { preview, x: 10, y: 20 });
  await f.agent.call("preview_swipe", { preview, x1: 1, y1: 2, x2: 3, y2: 4 });
  await f.agent.call("preview_type", { preview, text: "hello", submit: true });
  await f.agent.call("preview_rotate", { preview, orientation: "landscape" });
  await f.agent.call("preview_press_button", { preview, button: "home" });
  await f.agent.call("preview_press_button", { preview, button: "crown", delta: 1 });
  await f.agent.call("preview_press_button", { preview, button: "unfold" });
  await f.agent.call("preview_press_button", { preview, button: "fold" });
  expect(f.device.inputs).toEqual([
    { kind: "touch", action: "down", pointerId: 0, x: 10, y: 20 },
    { kind: "touch", action: "up", pointerId: 0, x: 10, y: 20 },
    { kind: "swipe", x1: 1, y1: 2, x2: 3, y2: 4, durationMs: 300 },
    { kind: "text", text: "hello" },
    { kind: "text", text: "\n" },
    { kind: "orientation", value: "landscape" },
    { kind: "button", value: "home" },
    { kind: "crown", delta: 1 },
    { kind: "fold", value: "open" },
    { kind: "fold", value: "folded" },
  ]);

  expect(data(await f.agent.call("preview_logs", { preview }))).toMatchObject({
    previews: [{ preview, phase: "launched", failedSteps: [], buildIssues: [] }],
  });
  expect(data(await f.agent.call("preview_stop", { preview }))).toMatchObject({ stopped: true });
  expect(f.device.stops).toHaveBeenCalledTimes(1);
});

test("takes a screenshot of a rotated screen whose size is swapped", async () => {
  const f = setup();
  const preview = await f.startMine();
  f.device.state.size = { width: 640, height: 320 };
  expect(data(await f.agent.call("preview_screenshot", { preview }))).toMatchObject({
    width: 640,
    height: 320,
  });
});

test("the browser switch, the agent list, the connected person and the workspace all deny", async () => {
  const f = setup();
  f.state.enabled = false;
  expect(await errorCode(f.agent.call("preview_list"))).toBe("preview_disabled");
  f.state.enabled = true;
  f.state.listed = false;
  const unlisted = await f.agent.call("preview_start", { targetId: "android" });
  expect(data(unlisted)).toMatchObject({
    code: "preview_denied",
    message: "Not on the owner's list.",
  });
  f.state.listed = true;
  f.state.connected = false;
  expect(await errorCode(f.agent.call("preview_list"))).toBe("preview_denied");
  f.state.connected = true;
  f.state.accessWorkspace = "b";
  expect(await errorCode(f.agent.call("preview_list"))).toBe("preview_denied");
  expect(f.device.launch).not.toHaveBeenCalled();
});

test("an agent cannot reach another workspace's preview", async () => {
  const f = setup();
  const preview = await f.startMine();
  f.state.accessWorkspace = "b";
  const other = f.toolsFor("agent-two", "b");
  expect(data(await other.call("preview_list"))).toMatchObject({ previews: [] });
  expect(await errorCode(other.call("preview_screenshot", { preview }))).toBe("preview_not_found");
  expect(await errorCode(other.call("preview_tap", { preview, x: 1, y: 1 }))).toBe(
    "preview_not_found",
  );
  expect(await errorCode(other.call("preview_stop", { preview }))).toBe("preview_not_found");
  expect(f.device.stops).not.toHaveBeenCalled();
});

test("a paired originator needs a view grant to see and a control grant to act", async () => {
  const f = setup({ principalId: "phone-pairing" });
  const preview = await f.startMine();

  f.state.grant = "view";
  expect(data(await f.agent.call("preview_list"))).toMatchObject({
    previews: [{ preview, canControl: false }],
  });
  expect((await f.agent.call("preview_screenshot", { preview })).isError).toBeUndefined();
  expect(await errorCode(f.agent.call("preview_tap", { preview, x: 1, y: 1 }))).toBe(
    "preview_denied",
  );
  expect(await errorCode(f.agent.call("preview_start", { targetId: "android" }))).toBe(
    "preview_denied",
  );

  f.state.grant = "none";
  expect(data(await f.agent.call("preview_list"))).toMatchObject({ previews: [] });
  expect(await errorCode(f.agent.call("preview_screenshot", { preview }))).toBe(
    "preview_not_found",
  );
  expect(data(await f.agent.call("preview_logs"))).toEqual({ previews: [] });
  expect(f.device.inputs).toEqual([]);
});

test("revoking a grant stops an already open control lease", async () => {
  const f = setup({ principalId: "phone-pairing" });
  const preview = await f.startMine();
  await f.agent.call("preview_tap", { preview, x: 1, y: 1 });
  expect(f.device.inputs).toHaveLength(2);
  f.state.grant = "view";
  expect(await errorCode(f.agent.call("preview_tap", { preview, x: 1, y: 1 }))).toBe(
    "preview_denied",
  );
  f.state.grant = "control";
  f.state.listed = false;
  expect(await errorCode(f.agent.call("preview_tap", { preview, x: 1, y: 1 }))).toBe(
    "preview_denied",
  );
  expect(f.device.inputs).toHaveLength(2);
});

test("a view-only device refuses control even for the local owner", async () => {
  const f = setup({ viewOnly: true });
  const preview = await f.startMine();
  expect((await f.agent.call("preview_screenshot", { preview })).isError).toBeUndefined();
  expect(await errorCode(f.agent.call("preview_tap", { preview, x: 1, y: 1 }))).toBe(
    "preview_view_only",
  );
});

test("a person's preview is visible but never restarted or stopped by an agent", async () => {
  const f = setup();
  const person = await f.startPersons();
  expect(data(await f.agent.call("preview_list"))).toMatchObject({
    previews: [{ preview: "default", startedByYou: false }],
  });
  expect(await errorCode(f.agent.call("preview_start", { targetId: "android" }))).toBe(
    "preview_busy",
  );
  expect(await errorCode(f.agent.call("preview_stop", { preview: "default" }))).toBe(
    "preview_not_yours",
  );
  expect(f.device.launch).toHaveBeenCalledTimes(1);
  await f.service.releaseAll();
  expect(f.device.stops).not.toHaveBeenCalled();
  expect(person.peekState?.()?.phase).toBe("launched");
  await person.dispose();
});

test("only the agent that started a preview stops it, and its previews end with it", async () => {
  const f = setup();
  const preview = await f.startMine();
  const other = f.toolsFor("agent-two");
  expect(await errorCode(other.call("preview_stop", { preview }))).toBe("preview_not_yours");
  expect(f.device.stops).not.toHaveBeenCalled();

  type Listener = Parameters<
    Parameters<typeof connectAgentPreviewLifecycle>[1]["agents"]["subscribe"]
  >[0];
  let emit!: Listener;
  let settingsChanged!: () => void;
  connectAgentPreviewLifecycle(f.service, {
    agents: {
      subscribe: (listener) => {
        emit = listener;
        return () => {};
      },
    },
    onSettingsChange: (listener) => {
      settingsChanged = listener;
      return () => {};
    },
    enabled: () => f.state.enabled,
  });
  settingsChanged();
  emit({ type: "agent_removed", agentId: "agent-two", internal: false });
  expect(f.device.stops).not.toHaveBeenCalled();
  emit({ type: "agent_removed", agentId: "agent-one", internal: false });
  await vi.waitFor(() => expect(f.device.stops).toHaveBeenCalledTimes(1));

  await f.startMine();
  f.state.enabled = false;
  settingsChanged();
  await vi.waitFor(() => expect(f.device.stops).toHaveBeenCalledTimes(2));
});

test("reports why a launch failed and lets the agent start again", async () => {
  const f = setup();
  f.device.state.launchError = Object.assign(new Error("ANDROID_BUILD_FAILED"), {
    code: "ANDROID_BUILD_FAILED",
  });
  const first = data(await f.agent.call("preview_start", { targetId: "android" })) as {
    preview: string;
  };
  await vi.waitFor(async () =>
    expect(data(await f.agent.call("preview_logs", { preview: first.preview }))).toMatchObject({
      previews: [{ phase: "failed", code: expect.any(String) }],
    }),
  );
  const screenshot = await f.agent.call("preview_screenshot", { preview: first.preview });
  expect(data(screenshot)).toMatchObject({
    code: "preview_not_running",
    reason: expect.any(String),
  });

  f.device.state.launchError = undefined;
  await f.startMine();
});

test("names an unknown target and the ones that exist", async () => {
  const f = setup();
  const result = await f.agent.call("preview_start", { targetId: "ios" });
  expect(data(result)).toMatchObject({
    code: "preview_not_found",
    message: expect.stringContaining("Available: android"),
  });
  expect(f.device.launch).not.toHaveBeenCalled();
});

test("returns the device's diagnostic code and no free text", async () => {
  const f = setup();
  const preview = await f.startMine();
  f.device.state.inputError = new Error("IOS_XCTEST_INPUT_TIMEOUT");
  const result = await f.agent.call("preview_tap", { preview, x: 1, y: 1 });
  expect(data(result)).toMatchObject({
    code: "preview_failed",
    reason: "IOS_XCTEST_INPUT_TIMEOUT",
  });
  f.device.state.inputError = new Error("spawn C:/Users/someone/adb ENOENT");
  const unsafe = await f.agent.call("preview_tap", { preview, x: 1, y: 1 });
  expect(JSON.stringify(unsafe)).not.toContain("someone");
  expect(previewReason(new Error("outer", { cause: new Error("IOS_CAPTURE_BUSY") }))).toBe(
    "IOS_CAPTURE_BUSY",
  );
});

test("logs why an input failed without telling the agent", async () => {
  const f = setup();
  const preview = await f.startMine();
  f.device.state.inputError = new Error("simulator input helper went away");
  const result = await f.agent.call("preview_tap", { preview, x: 1, y: 1 });
  expect(data(result)).toMatchObject({ reason: "PREVIEW_ACCESS_DENIED" });
  expect(JSON.stringify(result)).not.toContain("went away");
  expect(f.logger.warn).toHaveBeenCalledWith(
    expect.objectContaining({
      command: "preview_tap",
      causes: [
        "NativePreviewChannelDenied: PREVIEW_ACCESS_DENIED",
        "Error: simulator input helper went away",
      ],
    }),
    "An agent's preview input failed",
  );
});

test("says so when the preview refuses what was typed", async () => {
  const f = setup();
  const preview = await f.startMine();
  f.device.state.inputError = new NativeInputRefused("text-no-field");
  const result = await f.agent.call("preview_type", { preview, text: "hi" });
  expect(await errorCode(Promise.resolve(result))).toBe("preview_unsupported");
  expect(JSON.stringify(result)).toContain("No text field has focus");
});

test("rejects arguments outside the schema without reaching the device", async () => {
  const f = setup();
  const preview = await f.startMine();
  expect(await errorCode(f.agent.call("preview_tap", { preview, x: -1, y: 1 }))).toBe(
    "preview_unsupported",
  );
  expect(await errorCode(f.agent.call("preview_press_button", { preview, button: "crown" }))).toBe(
    "preview_unsupported",
  );
  expect(f.device.inputs).toEqual([]);
});

test("preview_elements lists the screen's elements with tap centers", async () => {
  const f = setup();
  const preview = await f.startMine();
  expect(data(await f.agent.call("preview_elements", { preview }))).toMatchObject({
    preview,
    width: 320,
    height: 640,
    elements: [{ ref: 0, role: "Button", label: "Go", x: 160, y: 320 }],
  });
});

test("reports the preview an agent drives, names its device and ends with the turn", async () => {
  const f = setup();
  expect(f.service.current("agent-one")).toBeNull();
  const preview = await f.startMine();
  await f.agent.call("preview_screenshot", { preview });
  // The name is learned from an inspection made after the first use.
  await vi.waitFor(() =>
    expect(f.service.current("agent-one")).toMatchObject({
      preview,
      targetId: "android",
      label: "Android",
      platform: "android",
      frame: { dataBase64: "AQI=", width: 320, height: 640 },
    }),
  );
  expect(f.service.current("agent-two")).toBeNull();
  f.turn.id = "turn-2";
  expect(f.service.current("agent-one")).toBeNull();
});

test("shows a person's preview the agent drives, and drops its own once stopped", async () => {
  const f = setup();
  await f.startPersons();
  await f.agent.call("preview_tap", { preview: "default", x: 1, y: 1 });
  expect(f.service.current("agent-one")).toMatchObject({ preview: "default", frame: null });
  const mine = setup();
  const preview = await mine.startMine();
  expect(mine.service.current("agent-one")).toMatchObject({ preview });
  await mine.agent.call("preview_stop", { preview });
  expect(mine.service.current("agent-one")).toBeNull();
});

test("a refused call shows nothing", async () => {
  const f = setup({ principalId: "phone-pairing" });
  await f.startPersons();
  f.state.grant = "none";
  expect((await f.agent.call("preview_screenshot", { preview: "default" })).isError).toBe(true);
  expect(f.service.current("agent-one")).toBeNull();
});
