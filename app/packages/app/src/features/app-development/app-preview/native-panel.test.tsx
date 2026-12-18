/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { NativePreviewStartPanel } from "./native-panel";

const h = vi.hoisted(() => ({
  control: vi.fn(),
  projectSetupSupported: false,
  watchSupported: false,
  wearSupported: false,
  noControl: false,
  diagnosticsSupported: false,
  liveUpdatesSupported: false,
  runtimeSupported: false,
  timelineSupported: false,
  flutterSupported: false,
  runtime: null as unknown,
  workspace: null as null | {
    project: { projectKey: string };
    gitRuntime: { currentBranch: string };
  },
  createSyncModel: vi.fn(() => ({ close: vi.fn(), getState: () => ({}) })),
  syncConnectedNativeTarget: vi.fn(async () => {}),
}));
vi.mock("./native-connected-sync", () => ({
  createConnectedNativeSync: h.createSyncModel,
  syncConnectedNativeTarget: h.syncConnectedNativeTarget,
}));
vi.mock("./native-connected-target-tools", () => ({ NativeConnectedTargetTools: () => null }));
vi.mock("@/stores/session-store-hooks", () => ({ useWorkspace: () => h.workspace }));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_server: string, feature: string) => {
    if (feature === "nativeBuildDiagnostics") return h.diagnosticsSupported;
    if (feature === "nativePreviewLiveUpdates") return h.liveUpdatesSupported;
    if (feature === "nativeRuntimeConsole") return h.runtimeSupported;
    if (feature === "nativeBuildTimeline") return h.timelineSupported;
    if (feature === "nativeFlutter") return h.flutterSupported;
    if (feature === "nativeWatchPreview") return h.watchSupported;
    if (feature === "nativeWearPreview") return h.wearSupported;
    return h.projectSetupSupported;
  },
}));
vi.mock("lucide-react-native", () => {
  const icon = () => null;
  return {
    AlertTriangle: icon,
    Check: icon,
    CheckCircle2: icon,
    ChevronDown: icon,
    ChevronRight: icon,
    Circle: icon,
    ExternalLink: icon,
    Info: icon,
    Play: icon,
    RefreshCw: icon,
    Smartphone: icon,
    Square: icon,
    XCircle: icon,
  };
});
// Status icons only need icon sizes; the full theme module loads syntax highlighting.
vi.mock("@/styles/theme", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/styles/theme")>()),
  ICON_SIZE: { xs: 12, sm: 14, md: 16, lg: 20 },
}));
vi.mock("@/components/ui/alert", () => ({
  Alert: ({ title, description }: { title?: string; description?: React.ReactNode }) => (
    <div role="alert">
      {title}
      {description}
    </div>
  ),
}));
vi.mock("@/components/ui/select-field", () => ({
  SelectField: ({
    label,
    options,
    value,
    onChange,
  }: {
    label: string;
    options: { id: string; value: string; label: string }[];
    value: string;
    onChange(value: string): void;
  }) => {
    const change = React.useCallback(
      (event: React.ChangeEvent<HTMLSelectElement>) => onChange(event.target.value),
      [onChange],
    );
    return (
      <select aria-label={label} value={value} onChange={change}>
        {options.map((option) => (
          <option key={option.id} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  },
}));
vi.mock("./native-preview-toolbar", () => ({ NativePreviewToolbar: () => null }));
// Lifecycle unit fixtures omit themed presentation. The browser toolbar cases
// exercise the real tooltip, including hover and menu reachability.
vi.mock("./toolbar-layout", () => ({
  PreviewActionHint: ({ children }: React.PropsWithChildren) => children,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => h.runtime,
  useHostRuntimeClient: () => ({ nativePreview: h.noControl ? {} : { control: h.control } }),
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getNativeSimulatorBridge: () => undefined,
  SimulatorView: () => null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    accessibilityLabel,
  }: React.PropsWithChildren<{
    onPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
  }>) => (
    <button type="button" onClick={onPress} disabled={disabled} aria-label={accessibilityLabel}>
      {children}
    </button>
  ),
}));
// Reuse the configured shared test theme so current control geometry has all tokens.
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  return {
    ...original,
    useUnistyles: () => ({ ...original.useUnistyles(), rt: { breakpoint: "md" } }),
  };
});

const inspect = {
  ok: true as const,
  inventory: {
    targets: [
      {
        id: "ios-app",
        platform: "ios" as const,
        label: "iOS app",
        variants: ["debug"],
        schemes: ["Amble"],
      },
    ],
    requirements: [{ id: "xcode", label: "Xcode", status: "ready" as const, detail: "" }],
    setupRequired: false,
  },
};

beforeEach(() => {
  h.diagnosticsSupported = false;
  h.liveUpdatesSupported = false;
  h.runtimeSupported = false;
  h.timelineSupported = false;
  h.flutterSupported = false;
  h.projectSetupSupported = false;
  h.watchSupported = false;
  h.wearSupported = false;
  h.runtime = null;
  h.workspace = null;
  h.createSyncModel.mockClear();
  h.syncConnectedNativeTarget.mockClear();
  h.control.mockReset();
  h.control.mockImplementation(({ action }: { action: { kind: string } }) => {
    if (action.kind === "inspect") return Promise.resolve(inspect);
    if (action.kind === "start")
      return Promise.resolve({
        ok: true,
        state: {
          projectId: "project-a",
          workspaceId: "workspace-a",
          targetId: "ios-app",
          revision: 1,
          phase: "launched",
        },
      });
    return Promise.resolve({
      ok: true,
      state: {
        projectId: "project-a",
        workspaceId: "workspace-a",
        targetId: "ios-app",
        revision: 1,
        phase: "stopped",
      },
    });
  });
});
afterEach(cleanup);

it("negotiates console and timeline independently and retains the build tools slot with blocked readiness", async () => {
  h.runtimeSupported = true;
  h.control.mockResolvedValue({
    ...inspect,
    inventory: {
      ...inspect.inventory,
      requirements: [
        { id: "xcode", label: "Xcode", status: "unknown", detail: "Tool inspection unavailable." },
      ],
    },
  });
  const tools = vi.fn(({ active }: { active: boolean }) => (
    <span>{active ? "Build tools active" : "Build tools paused"}</span>
  ));
  const panel = (
    <NativePreviewStartPanel
      serverId="host-a"
      workspaceId="workspace-a"
      projectId="project-a"
      renderBuildActions={tools}
    />
  );
  const view = render(<RetainedPanelActivity active>{panel}</RetainedPanelActivity>);
  await waitFor(() => expect(view.getByText("Build tools active")).toBeTruthy());
  expect(view.getByText("Unavailable")).toBeTruthy();
  expect(view.getByRole("button", { name: "Start native preview" }).hasAttribute("disabled")).toBe(
    true,
  );
  expect(h.control.mock.calls[0]![0]).toMatchObject({ includeRuntimeConsole: true });
  expect(h.control.mock.calls[0]![0]).not.toHaveProperty("includeBuildTimeline");
  expect(tools.mock.calls.at(-1)![0]).toMatchObject({ target: { id: "ios-app" }, active: true });
  view.rerender(<RetainedPanelActivity active={false}>{panel}</RetainedPanelActivity>);
  expect(view.getByText("Build tools paused")).toBeTruthy();
});

it("opts into Flutter inventory/start and reloads the current Flutter app without an Expo mode selector", async () => {
  h.flutterSupported = true;
  h.timelineSupported = true;
  const target = {
    ...inspect.inventory.targets[0]!,
    id: "flutter-ios",
    framework: "flutter",
    label: "Flutter iOS",
  };
  const state = {
    projectId: "project-a",
    workspaceId: "workspace-a",
    targetId: target.id,
    revision: 1,
    phase: "launched",
  };
  h.control.mockImplementation(({ action }) =>
    Promise.resolve(
      action.kind === "inspect"
        ? { ...inspect, inventory: { ...inspect.inventory, targets: [target] } }
        : { ok: true, state },
    ),
  );
  const tools = vi.fn(({ active }: { active: boolean }) => (
    <span>{active ? "Tools active" : "Tools paused"}</span>
  ));
  const view = render(
    <NativePreviewStartPanel
      serverId="host-a"
      workspaceId="workspace-a"
      projectId="project-a"
      renderBuildActions={tools}
    />,
  );
  await waitFor(() => expect(view.getByRole("option", { name: "Flutter iOS" })).toBeTruthy());
  expect(h.control.mock.calls[0]![0]).toMatchObject({
    includeBuildTimeline: true,
    action: { includeFlutter: true },
  });
  expect(h.control.mock.calls[0]![0]).not.toHaveProperty("includeRuntimeConsole");
  fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
  await waitFor(() => expect(view.getByRole("button", { name: "Hot reload" })).toBeTruthy());
  expect(
    h.control.mock.calls.find(([input]) => input.action.kind === "start")![0].action,
  ).toMatchObject({ includeFlutter: true });
  expect(view.queryByRole("combobox", { name: "Native preview updates" })).toBeNull();
  expect(tools.mock.calls.at(-1)![0]).toMatchObject({
    target: { framework: "flutter" },
    active: true,
  });
  fireEvent.click(view.getByRole("button", { name: "Hot restart" }));
  await waitFor(() =>
    expect(
      h.control.mock.calls.some(
        ([input]) => input.action.kind === "reload" && input.action.mode === "hot-restart",
      ),
    ).toBe(true),
  );
});

function called(kind: string): boolean {
  return h.control.mock.calls.some(([input]) => input.action.kind === kind);
}

function callCount(kind: string): number {
  return h.control.mock.calls.filter(([input]) => input.action.kind === kind).length;
}

describe("NativePreviewStartPanel", () => {
  it("opts into diagnostics only with host support and opens admitted failed-build source", async () => {
    h.diagnosticsSupported = true;
    const original = h.control.getMockImplementation()!;
    h.control.mockImplementation(async (input) =>
      input.action.kind === "start"
        ? {
            ok: true,
            state: {
              projectId: "project-a",
              workspaceId: "workspace-a",
              targetId: "ios-app",
              revision: 1,
              phase: "failed",
              code: "NATIVE_IOS_BUILD_FAILED",
              buildDiagnostics: {
                stage: "compiling",
                sequence: 1,
                completedUnits: 1,
                truncated: false,
                issues: [
                  {
                    severity: "error",
                    message: "Cannot find a declaration in scope.",
                    location: { path: "ios/App.swift", line: 4, column: 2 },
                  },
                ],
              },
            },
          }
        : original(input),
    );
    const onOpenSource = vi.fn();
    const view = render(
      <NativePreviewStartPanel
        serverId="host-a"
        workspaceId="workspace-a"
        projectId="project-a"
        onOpenSource={onOpenSource}
      />,
    );
    await waitFor(() => expect(called("inspect")).toBe(true));
    fireEvent.click(await view.findByRole("button", { name: "Start native preview" }));
    fireEvent.click(await view.findByRole("button", { name: "Build issues" }));
    fireEvent.click(view.getByRole("button", { name: "Open source ios/App.swift:4:2" }));
    expect(onOpenSource).toHaveBeenCalledWith({
      path: "ios/App.swift",
      lineStart: 4,
      columnStart: 2,
    });
    expect(h.control.mock.calls.every(([input]) => input.includeBuildDiagnostics === true)).toBe(
      true,
    );
  });
  it("selecting a live/bundled mode does not launch and only capable Expo hosts receive the choice", async () => {
    h.liveUpdatesSupported = true;
    h.projectSetupSupported = true;
    const original = h.control.getMockImplementation()!;
    h.control.mockImplementation((input) =>
      input.action.kind === "inspect"
        ? Promise.resolve({
            ...inspect,
            inventory: {
              ...inspect.inventory,
              projectSetup: {
                kind: "expo",
                cliReady: true,
                platforms: [{ platform: "ios", status: "present" }],
              },
            },
          })
        : original(input),
    );
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    const choice = await view.findByRole("combobox", { name: "Native preview updates" });
    fireEvent.change(choice, { target: { value: "bundled" } });
    expect(called("start")).toBe(false);
    fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
    await waitFor(() => expect(called("start")).toBe(true));
    expect(h.control).toHaveBeenCalledWith(
      expect.objectContaining({ action: expect.objectContaining({ updateMode: "bundled" }) }),
    );
    expect(h.control.mock.calls.every(([input]) => !("includeBuildDiagnostics" in input))).toBe(
      true,
    );
  });
  it("legacy hosts receive neither new field nor an update-mode control", async () => {
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    fireEvent.click(await view.findByRole("button", { name: "Start native preview" }));
    await waitFor(() => expect(called("start")).toBe(true));
    expect(view.queryByRole("combobox", { name: "Native preview updates" })).toBeNull();
    for (const [input] of h.control.mock.calls) {
      expect(input).not.toHaveProperty("includeBuildDiagnostics");
      expect(input.action).not.toHaveProperty("updateMode");
    }
  });
  it("negotiates Wear separately and explains the current view-only limit", async () => {
    h.wearSupported = true;
    h.control.mockResolvedValue({
      ok: true,
      inventory: {
        targets: [
          {
            id: "wear",
            platform: "wearos",
            label: "Wear OS · Small round",
            viewOnly: true,
            variants: ["debug"],
            schemes: [],
          },
        ],
        requirements: [],
        setupRequired: false,
      },
    });
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() =>
      expect(view.getByRole("option", { name: "Wear OS · Small round" })).toBeTruthy(),
    );
    expect(h.control).toHaveBeenCalledWith({
      workspaceId: "workspace-a",
      action: { kind: "inspect", includeWearos: true },
    });
    expect(view.getByText(/Wear OS preview is view-only/)).toBeTruthy();
    expect(view.queryByText(/Digital Crown/)).toBeNull();
  });
  it("requests watch inventory only from a capable host and labels its view-only support", async () => {
    h.watchSupported = true;
    h.control.mockResolvedValue({
      ok: true,
      inventory: {
        targets: [
          {
            id: "watch",
            platform: "watchos",
            label: "Watch app",
            viewOnly: true,
            variants: [],
            schemes: ["Watch"],
          },
        ],
        requirements: [],
        setupRequired: false,
      },
    });
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByRole("option", { name: "Watch app" })).toBeTruthy());
    expect(h.control).toHaveBeenCalledWith({
      workspaceId: "workspace-a",
      action: { kind: "inspect", includeWatchos: true },
    });
    expect(view.getByText(/Watch preview is view-only/)).toBeTruthy();
  });
  it("retains one reservation through React effect replay and closes it on unmount", async () => {
    h.control.mockImplementation(({ action }: { action: { kind: string } }) =>
      Promise.resolve(action.kind === "inspect" ? inspect : { ok: true }),
    );
    const view = render(
      <React.StrictMode>
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
          previewId="screen-a"
        />
      </React.StrictMode>,
    );
    await waitFor(() => expect(view.getByRole("option", { name: "iOS app" })).toBeTruthy());
    expect(callCount("close")).toBe(0);
    view.unmount();
    await waitFor(() => expect(callCount("close")).toBe(1));
  });

  it("shows one specific launch failure without duplicating the generic message", async () => {
    h.control.mockImplementation(async ({ action }) =>
      action.kind === "inspect"
        ? inspect
        : {
            ok: true,
            state: {
              projectId: "project-a",
              workspaceId: "workspace-a",
              targetId: "ios-app",
              revision: 2,
              phase: action.kind === "stop" ? "stopped" : "failed",
              code: "IOS_XCTEST_BUILD_FAILED",
            },
          },
    );
    const ui = render(
      <NativePreviewStartPanel serverId="host" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() =>
      expect(
        (ui.getByRole("button", { name: "Start native preview" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    fireEvent.click(ui.getByRole("button", { name: "Start native preview" }));
    await waitFor(() => expect(ui.getAllByRole("alert")).toHaveLength(1));
    expect(ui.getByRole("alert").textContent).toContain("IOS_XCTEST_BUILD_FAILED");
    expect(ui.queryByText("NATIVE_PREVIEW_FAILED")).toBeNull();
  });
  it("shows unprepared Expo projects and runs setup only after an explicit platform choice", async () => {
    h.projectSetupSupported = true;
    const onDetected = vi.fn();
    h.control.mockImplementation(({ action }: { action: { kind: string } }) =>
      Promise.resolve(
        action.kind === "inspect"
          ? {
              ok: true,
              inventory: {
                targets: [],
                requirements: [],
                setupRequired: true,
                projectSetup: {
                  kind: "expo",
                  cliReady: true,
                  platforms: [
                    { platform: "ios", status: "missing" },
                    { platform: "android", status: "missing" },
                  ],
                },
              },
            }
          : { ok: true, projectPreparation: { platform: "android", phase: "preparing" } },
      ),
    );
    const view = render(
      <NativePreviewStartPanel
        serverId="host-a"
        workspaceId="workspace-a"
        projectId="project-a"
        onDetected={onDetected}
      />,
    );
    await waitFor(() =>
      expect(view.getByRole("button", { name: "Prepare Android project" })).toBeTruthy(),
    );
    // Detection is reported from a passive effect after the inventory commit.
    await waitFor(() => expect(onDetected).toHaveBeenLastCalledWith(true));
    expect(called("project-prepare")).toBe(false);
    expect(
      h.control.mock.calls.find(([input]) => input.action.kind === "inspect")?.[0].action,
    ).toEqual({ kind: "inspect", includeProjectSetup: true });
    fireEvent.click(view.getByRole("button", { name: "Prepare Android project" }));
    await waitFor(() => expect(called("project-prepare")).toBe(true));
    expect(
      h.control.mock.calls.find(([input]) => input.action.kind === "project-prepare")?.[0].action,
    ).toEqual({ kind: "project-prepare", platform: "android" });
    view.unmount();
    await waitFor(() => expect(called("project-cancel")).toBe(true));
  });
  it("keeps the original inspection request for hosts without Expo setup support", async () => {
    const view = render(
      <NativePreviewStartPanel
        serverId="host-old"
        workspaceId="workspace-a"
        projectId="project-a"
      />,
    );
    await waitFor(() => expect(called("inspect")).toBe(true));
    expect(
      h.control.mock.calls.find(([input]) => input.action.kind === "inspect")?.[0].action,
    ).toEqual({ kind: "inspect" });
    expect(view.queryByRole("button", { name: "Prepare iOS project" })).toBeNull();
  });
  it("inspects passively and starts the selected native target", async () => {
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByRole("option", { name: "iOS app" })).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
    const started = () => h.control.mock.calls.some(([input]) => input.action.kind === "start");
    await waitFor(() => expect(started()).toBe(true));
    const startCall = h.control.mock.calls.find(([input]) => input.action.kind === "start");
    expect(startCall?.[0].action).toMatchObject({ scheme: "Amble" });
    expect(startCall?.[0].action).not.toHaveProperty("variant");
  });

  it("capability updates do not cancel a pending native launch", async () => {
    h.projectSetupSupported = true;
    h.control.mockImplementation(({ action }: { action: { kind: string } }) => {
      if (action.kind === "inspect") return Promise.resolve(inspect);
      if (action.kind === "start") return new Promise(() => undefined);
      return Promise.resolve({ ok: true });
    });
    const panel = (
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />
    );
    const view = render(panel);
    await waitFor(() => expect(view.getByRole("option", { name: "iOS app" })).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
    await waitFor(() =>
      expect(view.getByRole("button", { name: "Cancel native preview" })).toBeTruthy(),
    );
    h.projectSetupSupported = false;
    await act(async () =>
      view.rerender(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    expect(called("stop")).toBe(false);
    expect(view.getByRole("button", { name: "Cancel native preview" })).toBeTruthy();
    h.projectSetupSupported = true;
    await act(async () => view.rerender(panel));
    expect(called("stop")).toBe(false);
    expect(h.control.mock.calls.filter(([input]) => input.action.kind === "inspect")).toHaveLength(
      1,
    );
  });

  it("a late setup capability refreshes passive metadata without stopping the preview", async () => {
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByRole("option", { name: "iOS app" })).toBeTruthy());
    h.projectSetupSupported = true;
    await act(async () =>
      view.rerender(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    const inspectedSetup = () =>
      h.control.mock.calls.some(([input]) => input.action.includeProjectSetup === true);
    await waitFor(() => expect(inspectedSetup()).toBe(true));
    expect(called("stop")).toBe(false);
  });

  it("shows cancellation while a start request is pending and stops it", async () => {
    let resolveStart!: (value: unknown) => void;
    h.control.mockImplementation(({ action }: { action: { kind: string } }) => {
      if (action.kind === "inspect") return Promise.resolve(inspect);
      if (action.kind === "start")
        return new Promise((resolve) => {
          resolveStart = resolve;
        });
      return Promise.resolve({ ok: true, state: { phase: "stopped" } });
    });
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByRole("option", { name: "iOS app" })).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
    const cancel = await waitFor(() => view.getByRole("button", { name: "Cancel native preview" }));
    fireEvent.click(cancel);
    await waitFor(() => expect(called("stop")).toBe(true));
    resolveStart({ ok: true, state: { phase: "launched" } });
  });

  it("stops the old preview when the selected target changes", async () => {
    const twoTargets = {
      ...inspect,
      inventory: {
        ...inspect.inventory,
        targets: [
          ...inspect.inventory.targets,
          {
            id: "android-app",
            platform: "android" as const,
            label: "Android app",
            variants: ["debug"],
            schemes: [],
          },
        ],
      },
    };
    h.control.mockImplementation(({ action }: { action: { kind: string } }) => {
      if (action.kind === "inspect") return Promise.resolve(twoTargets);
      return Promise.resolve({
        ok: true,
        state: { phase: action.kind === "start" ? "launched" : "stopped" },
      });
    });
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByRole("option", { name: "iOS app" })).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
    await waitFor(() => expect(called("start")).toBe(true));
    fireEvent.change(view.getByRole("combobox", { name: "Native preview target" }), {
      target: { value: "android-app" },
    });
    await waitFor(() => expect(called("stop")).toBe(true));
  });

  it("warns before native idle stop and explicitly extends the owned target", async () => {
    const deadline = Date.now() + 25_000;
    const state = (idleDeadlineAt: number) => ({
      projectId: "project-a",
      workspaceId: "workspace-a",
      targetId: "ios-app",
      revision: 1,
      phase: "launched",
      idleDeadlineAt,
    });
    h.control.mockImplementation(({ action }: { action: { kind: string } }) => {
      if (action.kind === "inspect") return Promise.resolve(inspect);
      if (action.kind === "start" || action.kind === "status")
        return Promise.resolve({ ok: true, state: state(deadline) });
      if (action.kind === "keep-running")
        return Promise.resolve({ ok: true, state: state(Date.now() + 300_000) });
      return Promise.resolve({ ok: true, state: { phase: "stopped" } });
    });
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByRole("option", { name: "iOS app" })).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
    await waitFor(() => expect(view.getByText(/App stops in/)).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Keep native app running" }));
    await waitFor(() => expect(called("keep-running")).toBe(true));
    await waitFor(() => expect(view.queryByText(/App stops in/)).toBeNull());
  });

  it("explains a connection without native preview only in the full view", () => {
    h.noControl = true;
    try {
      const full = render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      );
      expect(full.getByText("Native preview unavailable")).toBeTruthy();
      full.unmount();
      const companion = render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
          fillAvailableSpace={false}
        />,
      );
      expect(companion.container.textContent).toBe("");
      expect(h.control).not.toHaveBeenCalled();
    } finally {
      h.noControl = false;
    }
  });

  it("explains an empty inventory in the full view and stays silent as a companion", async () => {
    const empty = {
      ok: true,
      inventory: { targets: [], requirements: [], setupRequired: false },
    };
    h.control.mockImplementation(() => Promise.resolve(empty));
    const full = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(full.getByText("No native app found")).toBeTruthy());
    fireEvent.click(full.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(callCount("inspect")).toBe(2));
    expect(called("start")).toBe(false);
    full.unmount();
    const companion = render(
      <NativePreviewStartPanel
        serverId="host-a"
        workspaceId="workspace-a"
        projectId="project-a"
        fillAvailableSpace={false}
      />,
    );
    await waitFor(() => expect(callCount("inspect")).toBe(3));
    await waitFor(() => expect(companion.container.textContent).toBe(""));
  });

  it("shows the host-reported phase and observed steps instead of raw phase text", async () => {
    let statusCalls = 0;
    h.control.mockImplementation(({ action }: { action: { kind: string } }) => {
      if (action.kind === "inspect") return Promise.resolve(inspect);
      const phase = action.kind === "start" ? "preparing" : "building";
      if (action.kind === "status" && ++statusCalls > 1) return new Promise(() => undefined);
      return Promise.resolve({
        ok: true,
        state: {
          projectId: "project-a",
          workspaceId: "workspace-a",
          targetId: "ios-app",
          revision: 1,
          phase,
        },
      });
    });
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByText("Ready to start")).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
    await waitFor(() => expect(view.getByText("Building...")).toBeTruthy(), { timeout: 3000 });
    expect(view.getByText("Compiling the native app")).toBeTruthy();
    expect(view.getByText("Preparing")).toBeTruthy();
    expect(view.queryByText("building")).toBeNull();
    expect(view.getByRole("button", { name: "Cancel native preview" }).textContent).toBe("Cancel");
  });

  it("shows readable readiness with each requirement's status and remediation", async () => {
    h.control.mockImplementation(({ action }: { action: { kind: string } }) => {
      if (action.kind === "inspect")
        return Promise.resolve({
          ...inspect,
          inventory: {
            ...inspect.inventory,
            requirements: [
              ...inspect.inventory.requirements,
              {
                id: "ios-runtime",
                label: "iOS Simulator runtime",
                status: "missing",
                detail: "Install a runtime in Xcode Settings.",
              },
            ],
          },
        });
      return new Promise(() => undefined);
    });
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByText("Finish setup to start")).toBeTruthy());
    expect(view.getByText("Host readiness")).toBeTruthy();
    expect(view.getByText("1 needs attention")).toBeTruthy();
    expect(view.getByText("Needs setup")).toBeTruthy();
    expect(view.getByText("Install a runtime in Xcode Settings.")).toBeTruthy();
    expect(
      (view.getByRole("button", { name: "Start native preview" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("sanitizes control failures", async () => {
    h.control.mockImplementation(({ action }: { action: { kind: string } }) =>
      action.kind === "inspect"
        ? Promise.resolve(inspect)
        : Promise.reject(new Error("SECRET /private/project")),
    );
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByRole("option", { name: "iOS app" })).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
    await waitFor(() =>
      expect(view.getByRole("alert").textContent).toContain(
        "The native preview could not be prepared.",
      ),
    );
    expect(view.getByRole("alert").textContent).toContain("NATIVE_PREVIEW_FAILED");
    expect(view.getByRole("alert").textContent).not.toContain("SECRET");
  });
  it("preserves a safe busy diagnostic from Start and gives a recovery action", async () => {
    h.control.mockImplementation(({ action }: { action: { kind: string } }) =>
      Promise.resolve(
        action.kind === "inspect" ? inspect : { ok: false, code: "NATIVE_PREVIEW_BUSY" },
      ),
    );
    const view = render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
    await waitFor(() => expect(view.getByRole("option", { name: "iOS app" })).toBeTruthy());
    fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
    await waitFor(() =>
      expect(view.getByRole("alert").textContent).toContain("NATIVE_PREVIEW_BUSY"),
    );
    expect(view.getByRole("alert").textContent).toContain("then refresh");
    expect(
      (
        view.getByRole("button", {
          name: "Refresh",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });
});

it("automatically starts once after inspection, consumes first and never restarts after Stop", async () => {
  const consumed = vi.fn();
  const original = h.control.getMockImplementation()!;
  h.control.mockImplementation((input) => {
    if (input.action.kind === "start") expect(consumed).toHaveBeenCalledTimes(1);
    return original(input);
  });
  const props = {
    serverId: "host-a",
    workspaceId: "workspace-a",
    projectId: "project-a",
    autoStart: true,
    onAutoStartConsumed: consumed,
  };
  const view = render(<NativePreviewStartPanel {...props} />);
  await waitFor(() =>
    expect(h.control.mock.calls.filter(([input]) => input.action.kind === "start")).toHaveLength(1),
  );
  await waitFor(() =>
    expect(view.getByRole("button", { name: "Stop native app" }).hasAttribute("disabled")).toBe(
      false,
    ),
  );
  fireEvent.click(view.getByRole("button", { name: "Stop native app" }));
  view.rerender(<NativePreviewStartPanel {...props} />);
  expect(h.control.mock.calls.filter(([input]) => input.action.kind === "start")).toHaveLength(1);
});

it("holds automatic native start while hidden and starts on first show", async () => {
  const panel = (
    <NativePreviewStartPanel
      serverId="host-a"
      workspaceId="workspace-a"
      projectId="project-a"
      autoStart
      onAutoStartConsumed={vi.fn()}
    />
  );
  const view = render(<RetainedPanelActivity active={false}>{panel}</RetainedPanelActivity>);
  await waitFor(() =>
    expect(
      view.getByRole("button", { name: "Start native preview" }).hasAttribute("disabled"),
    ).toBe(false),
  );
  expect(h.control.mock.calls.filter(([input]) => input.action.kind === "start")).toHaveLength(0);
  view.rerender(<RetainedPanelActivity active>{panel}</RetainedPanelActivity>);
  await waitFor(() =>
    expect(h.control.mock.calls.filter(([input]) => input.action.kind === "start")).toHaveLength(1),
  );
});

function connectedRuntime(macControl: ReturnType<typeof vi.fn>, emptyMac = false) {
  const macClient = {
    getConnectionState: () => ({ status: "connected" }),
    getLastServerInfoMessage: () => ({
      serverId: "mac",
      platform: "macos",
      permissions: ["workspace.read", "workspace.write"],
      features: {
        nativePreviewTabs: true,
        nativePreviewHostDevices: true,
        connectedBuild: true,
        nativeBuildDiagnostics: true,
      },
    }),
    fetchWorkspaces: async () => ({
      entries: emptyMac
        ? []
        : [
            {
              id: "mac-ws",
              projectId: "mac-project",
              projectDisplayName: "App",
              name: "main",
              title: "main",
              projectRootPath: "/Users/me/App",
              workspaceDirectory: "/Users/me/App",
              gitRuntime: { currentBranch: "main" },
              project: { projectKey: "remote:github.com/acme/app" },
            },
          ],
      pageInfo: { hasMore: false, nextCursor: null },
    }),
    nativePreview: { control: macControl },
  };
  return {
    getHosts: () => [
      { serverId: "host-a", label: "Windows PC" },
      { serverId: "mac", label: "MacBook Pro" },
    ],
    getClient: (id: string) =>
      id === "mac"
        ? macClient
        : {
            getConnectionState: () => ({ status: "connected" }),
            getLastServerInfoMessage: () => ({
              serverId: "host-a",
              platform: "win32",
              permissions: ["workspace.read", "workspace.write"],
              features: { connectedBuild: true },
            }),
          },
    subscribeHostList: () => () => {},
    subscribe: () => () => {},
  };
}
const connectedWorkspace = {
  project: { projectKey: "remote:github.com/acme/app" },
  gitRuntime: { currentBranch: "main" },
};

it("lists connected host simulators in the main picker and starts on the offering Mac", async () => {
  h.workspace = connectedWorkspace;
  const remoteControl = vi.fn(async ({ action }: { action: { kind: string } }) => {
    if (action.kind === "devices")
      return {
        ok: true,
        devices: [{ id: "ios_sim", platform: "ios", label: "iPhone 17 / iOS 27.0" }],
      };
    if (action.kind === "inspect")
      return {
        ok: true,
        inventory: {
          targets: [
            {
              id: "ios-remote",
              platform: "ios",
              label: "App / App / iPhone 17 / iOS 27.0",
              variants: [],
              schemes: ["App"],
            },
          ],
          requirements: [{ id: "xcode", label: "Xcode", status: "ready", detail: "" }],
          setupRequired: false,
        },
      };
    if (action.kind === "start")
      return {
        ok: true,
        state: {
          projectId: "mac-project",
          workspaceId: "mac-ws",
          targetId: "ios-remote",
          revision: 1,
          phase: "launched",
        },
      };
    return {
      ok: true,
      state: {
        projectId: "mac-project",
        workspaceId: "mac-ws",
        targetId: "ios-remote",
        revision: 1,
        phase: "launched",
      },
    };
  });
  h.runtime = connectedRuntime(remoteControl);
  const view = render(
    <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
  );
  await waitFor(() =>
    expect(
      view.getByRole("option", {
        name: "App / App / iPhone 17 / iOS 27.0 · MacBook Pro",
      }),
    ).toBeTruthy(),
  );
  expect(view.getByRole("option", { name: "iOS app · Windows PC" })).toBeTruthy();
  fireEvent.change(view.getByRole("combobox", { name: "Native preview target" }), {
    target: { value: "remote:mac:mac-ws:ios-remote" },
  });
  fireEvent.click(view.getByRole("button", { name: "Start native preview" }));
  await waitFor(() => expect(h.syncConnectedNativeTarget).toHaveBeenCalledOnce());
  expect(h.syncConnectedNativeTarget).toHaveBeenCalledWith(expect.anything(), {
    serverId: "mac",
    workspaceId: "mac-ws",
    projectId: "mac-project",
  });
  expect(h.createSyncModel).toHaveBeenCalledWith({
    serverId: "host-a",
    workspaceId: "workspace-a",
    projectId: "project-a",
  });
  await waitFor(() =>
    expect(remoteControl).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: "mac-ws",
        action: expect.objectContaining({ kind: "start", targetId: "ios-remote", scheme: "App" }),
      }),
    ),
  );
  expect(called("start")).toBe(false);
});

it("empty state distinguishes a missing native project, no Mac, and no device", async () => {
  h.control.mockResolvedValue({
    ok: true,
    inventory: { targets: [], requirements: [], setupRequired: false },
  });
  const first = render(
    <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
  );
  await waitFor(() => expect(first.getByText("No native app found")).toBeTruthy());
  expect(first.getByText(/no iOS or Android project/u)).toBeTruthy();
  first.unmount();

  const iosProject = {
    ok: true,
    inventory: {
      targets: [],
      requirements: [
        {
          id: "host",
          platform: "ios",
          label: "Mac host",
          status: "unsupported",
          detail: "Swift/iOS requires a Mac.",
        },
      ],
      setupRequired: true,
    },
  };
  h.control.mockResolvedValue(iosProject);
  const noMac = render(
    <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
  );
  await waitFor(() => expect(noMac.getByText("Connect a Mac for iOS")).toBeTruthy());
  noMac.unmount();

  h.workspace = connectedWorkspace;
  h.runtime = connectedRuntime(
    vi.fn(async ({ action }: { action: { kind: string } }) =>
      action.kind === "devices" ? { ok: true, devices: [] } : { ok: false },
    ),
    true,
  );
  const noDevice = render(
    <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
  );
  await waitFor(() =>
    expect(noDevice.getByText("No simulator or emulator available")).toBeTruthy(),
  );
});

it("does not consume or start automatically with blocked readiness", async () => {
  h.control.mockResolvedValue({
    ...inspect,
    inventory: {
      ...inspect.inventory,
      requirements: [{ id: "xcode", label: "Xcode", status: "missing", detail: "Install Xcode." }],
    },
  });
  const consumed = vi.fn();
  const view = render(
    <NativePreviewStartPanel
      serverId="host-a"
      workspaceId="workspace-a"
      projectId="project-a"
      autoStart
      onAutoStartConsumed={consumed}
    />,
  );
  await waitFor(() => expect(view.getByText("Install Xcode.")).toBeTruthy());
  expect(consumed).not.toHaveBeenCalled();
  expect(h.control.mock.calls.filter(([input]) => input.action.kind === "start")).toHaveLength(0);
});
