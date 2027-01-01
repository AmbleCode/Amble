import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativePreviewStartPanel } from "./native-panel";

const compactViewerSpace = { height: 360 };

const fixture = vi.hoisted(() => ({
  platform: "ios" as "ios" | "android" | "watchos" | "wearos",
  watchSupported: false,
  wearSupported: false,
  compactLayout: false,
  viewerControl: vi.fn(),
  phase: "launched",
  code: undefined as string | undefined,
  control: vi.fn(async ({ action }: { action: { kind: string; targetId?: string } }) =>
    action.kind === "inspect"
      ? {
          ok: true,
          inventory: {
            targets: [
              {
                id: `${fixture.platform}-app`,
                platform: fixture.platform,
                label: fixture.platform === "ios" ? "iOS app" : "Android app",
                variants: ["debug"],
                schemes: fixture.platform === "ios" ? ["Amble"] : [],
              },
            ],
            requirements: [{ id: "xcode", label: "Xcode", status: "ready", detail: "" }],
            setupRequired: false,
          },
        }
      : {
          ok: true,
          state: {
            projectId: "project-a",
            workspaceId: "workspace-a",
            targetId: action.targetId ?? `${fixture.platform}-app`,
            revision: 1,
            phase: fixture.phase,
            ...(fixture.code ? { code: fixture.code } : {}),
          },
        },
  ),
}));

vi.mock("./native-preview-toolbar", () => ({
  NativePreviewToolbar: ({
    onStop,
    onRestart,
    picker,
  }: {
    onStop(): void;
    onRestart(): void;
    picker: React.ReactNode;
  }) => (
    <div>
      {picker}
      <button type="button" aria-label="Stop native app" onClick={onStop}>
        Stop
      </button>
      <button type="button" aria-label="Restart native app" onClick={onRestart}>
        Restart
      </button>
    </div>
  ),
}));

test.each(
  ["ios", "android"].flatMap((platform) =>
    [true, false].map((accepted) => ({ platform, accepted })),
  ),
)(
  "$platform restart waits for confirmed shutdown (accepted: $accepted)",
  async ({ platform, accepted }) => {
    fixture.platform = platform as "ios" | "android";
    const original = fixture.control.getMockImplementation()!;
    let releaseStop: (() => void) | undefined;
    fixture.phase = "launched";
    fixture.control.mockImplementation(async ({ action }) => {
      if (action.kind !== "stop") return original({ action }) as never;
      await new Promise<void>((resolve) => {
        releaseStop = resolve;
      });
      return accepted
        ? ({
            ok: true,
            state: {
              projectId: "project-a",
              workspaceId: "workspace-a",
              targetId: null,
              revision: 2,
              phase: "stopped",
            },
          } as never)
        : ({ ok: false, code: "NATIVE_TARGET_DENIED" } as never);
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <NativePreviewStartPanel
            serverId="host-a"
            workspaceId="workspace-a"
            projectId="project-a"
          />,
        ),
      );
      await page.getByRole("button", { name: "Start native preview" }).click();
      await expect.element(page.getByTestId("native-viewer")).toBeVisible();
      const expectedStart =
        platform === "ios"
          ? { kind: "start", targetId: "ios-app", scheme: "Amble" }
          : { kind: "start", targetId: "android-app", variant: "debug" };
      expect(fixture.control).toHaveBeenCalledWith(
        expect.objectContaining({ action: expectedStart }),
      );
      fixture.control.mockClear();
      await page.getByRole("button", { name: "Restart native app" }).click();
      await expect.poll(() => Boolean(releaseStop)).toBe(true);
      expect(fixture.control.mock.calls.some(([input]) => input.action.kind === "start")).toBe(
        false,
      );
      await act(async () => releaseStop?.());
      if (accepted) {
        await expect
          .poll(
            () =>
              fixture.control.mock.calls.filter(([input]) => input.action.kind === "start").length,
          )
          .toBe(1);
        await expect.element(page.getByTestId("native-viewer")).toBeVisible();
        expect(fixture.control).toHaveBeenCalledWith(
          expect.objectContaining({ action: expectedStart }),
        );
      } else {
        await expect.element(page.getByRole("alert")).toHaveTextContent("NATIVE_TARGET_DENIED");
        expect(fixture.control.mock.calls.some(([input]) => input.action.kind === "start")).toBe(
          false,
        );
      }
    } finally {
      fixture.platform = "ios";
      fixture.control.mockImplementation(original);
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
// The notice reads the computer's settings, which this panel test has no query client for.
vi.mock("./simulator-control-setting", () => ({ PreviewSimulatorControlNotice: () => null }));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => undefined,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeClient: () => ({ nativePreview: { control: fixture.control } }),
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeatureAvailability: () => false,
  useHostFeatureAvailabilityMap: () => new Map(),
  useHostFeatureMap: () => new Map(),
  useHostFeature: (_server: string, feature: string) => {
    if (feature === "nativeWatchPreview") return fixture.watchSupported;
    return feature === "nativeWearPreview" && fixture.wearSupported;
  },
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getNativeSimulatorBridge: () => ({
    simulatorOpen: vi.fn(),
    simulatorCapture: vi.fn(),
    simulatorInput: vi.fn(),
    simulatorClose: vi.fn(),
  }),
  SimulatorView: ({ renderToolbar }: { renderToolbar?(controls: object): React.ReactNode }) => (
    <div data-testid="native-viewer">
      {renderToolbar?.({})}
      native viewer
      {fixture.compactLayout ? <div style={compactViewerSpace} /> : null}
      {fixture.compactLayout ? (
        <button type="button" onClick={fixture.viewerControl}>
          Viewer control
        </button>
      ) : null}
    </div>
  ),
  connectSimulatorBridge: vi.fn(async () => ({
    binding: { grant: "control" },
    viewport: { width: 2, height: 2 },
    capture: vi.fn(),
    input: vi.fn(),
    close: vi.fn(),
  })),
}));

test("native target inventory is visible in the browser preview start panel", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () => {
    root.render(
      <NativePreviewStartPanel serverId="host-a" workspaceId="workspace-a" projectId="project-a" />,
    );
  });
  await expect.poll(() => document.body.textContent ?? "").toContain("iOS app");
  await page.getByRole("button", { name: "Start native preview" }).click();
  await expect
    .poll(() => fixture.control.mock.calls.some(([input]) => input.action.kind === "start"))
    .toBe(true);
  root.unmount();
});

test.each([390, 1100])(
  "watch target and view-only limitation remain readable at %s pixels",
  async (width) => {
    await page.viewport(width, 900);
    const original = fixture.control.getMockImplementation()!;
    fixture.watchSupported = true;
    fixture.control.mockImplementation(async ({ action }) =>
      action.kind === "inspect"
        ? ({
            ok: true,
            inventory: {
              targets: [
                {
                  id: "watchos_target",
                  platform: "watchos",
                  label:
                    "Amble Watch / A project with a long descriptive name / Apple Watch Series 11 / watchOS 27.0",
                  viewOnly: true,
                  variants: [],
                  schemes: ["AmbleWatch"],
                },
              ],
              requirements: [],
              setupRequired: false,
            },
          } as never)
        : original({ action }),
    );
    const container = document.createElement("div");
    container.style.cssText = `display:flex;width:${width}px;height:800px`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <NativePreviewStartPanel
            serverId="host-a"
            workspaceId="workspace-a"
            projectId="project-a"
          />,
        ),
      );
      await expect.element(page.getByText(/Watch preview is view-only/)).toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Start native preview" }))
        .toBeEnabled();
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      expect(
        fixture.control.mock.calls.some(
          ([input]) => (input.action as { includeWatchos?: boolean }).includeWatchos,
        ),
      ).toBe(true);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      fixture.watchSupported = false;
      fixture.control.mockImplementation(original);
    }
  },
);

test.each([390, 1100])(
  "Wear setup and view-only scope remain usable at %s pixels",
  async (width) => {
    await page.viewport(width, 900);
    const original = fixture.control.getMockImplementation()!;
    fixture.wearSupported = true;
    let ready = false;
    fixture.control.mockImplementation(async ({ action }) =>
      action.kind === "inspect"
        ? ({
            ok: true,
            inventory: {
              targets: [
                {
                  id: "wearos_target",
                  platform: "wearos",
                  label:
                    "Wear OS / A project with a long descriptive name / Large round / android-36",
                  viewOnly: true,
                  variants: ["debug"],
                  schemes: [],
                },
              ],
              requirements: [
                {
                  id: "wear-system-image",
                  platform: "wearos",
                  label: "Wear OS system image",
                  status: ready ? "ready" : "missing",
                  detail: "Install a matching Wear OS image, then refresh.",
                },
              ],
              setupRequired: !ready,
            },
          } as never)
        : original({ action }),
    );
    const container = document.createElement("div");
    container.style.cssText = `display:flex;width:${width}px;height:800px`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <NativePreviewStartPanel
            serverId="host-a"
            workspaceId="workspace-a"
            projectId="project-a"
          />,
        ),
      );
      await expect.element(page.getByText(/Wear OS preview is view-only/)).toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Start native preview" }))
        .toBeDisabled();
      await page.getByRole("button", { name: "Review native preview setup" }).click();
      await expect
        .element(page.getByRole("button", { name: "Open Wear OS emulator setup" }))
        .toBeVisible();
      expect(document.body.textContent).not.toContain("Use a Mac with full Xcode.");
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      expect(
        fixture.control.mock.calls.some(
          ([input]) => (input.action as { includeWearos?: boolean }).includeWearos,
        ),
      ).toBe(true);
      const priorStarts = fixture.control.mock.calls.filter(
        ([input]) => input.action.kind === "start",
      ).length;
      ready = true;
      await page.getByRole("button", { name: "Refresh" }).click();
      await expect
        .element(page.getByRole("button", { name: "Start native preview" }))
        .toBeEnabled();
      expect(
        fixture.control.mock.calls.filter(([input]) => input.action.kind === "start").length,
      ).toBe(priorStarts);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      fixture.wearSupported = false;
      fixture.control.mockImplementation(original);
    }
  },
);

test("scrolls preview controls into reach in a compact workspace pane", async () => {
  fixture.compactLayout = true;
  fixture.phase = "launched";
  fixture.viewerControl.mockClear();
  const container = document.createElement("div");
  container.style.cssText = "display:flex;width:480px;height:360px;overflow:hidden";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    await page.getByRole("button", { name: "Start native preview" }).click();
    await page.getByRole("button", { name: "Viewer control" }).click();
    expect(fixture.viewerControl).toHaveBeenCalledOnce();
    const pane = container.getBoundingClientRect();
    const control = page
      .getByRole("button", { name: "Viewer control" })
      .element()
      .getBoundingClientRect();
    expect(control.top).toBeGreaterThanOrEqual(pane.top);
    expect(control.bottom).toBeLessThanOrEqual(pane.bottom + 1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    fixture.compactLayout = false;
  }
});

test("selects a simulator from the dropdown and hides the launched indicator", async () => {
  const original = fixture.control.getMockImplementation()!;
  fixture.phase = "launched";
  fixture.control.mockClear();
  fixture.control.mockImplementation(async ({ action }) => {
    const result = await original({ action });
    if (action.kind === "inspect" && result.inventory) {
      result.inventory.targets.push({
        ...result.inventory.targets[0]!,
        id: "ios-second",
        label: "iPhone · iOS 26.0",
      });
    }
    return result;
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    await page.getByRole("button", { name: "Native preview target (iOS app)" }).click();
    await page.getByText("iPhone · iOS 26.0", { exact: true }).click();
    await page.getByRole("button", { name: "Start native preview" }).click();
    await expect.element(page.getByTestId("native-viewer")).toBeVisible();
    expect(fixture.control).toHaveBeenCalledWith({
      workspaceId: "workspace-a",
      action: { kind: "start", targetId: "ios-second", scheme: "Amble" },
    });
    expect(container.textContent).not.toContain("launched");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    fixture.control.mockImplementation(original);
  }
});

test("stops a running native app and allows readiness inspection again", async () => {
  const original = fixture.control.getMockImplementation()!;
  fixture.phase = "launched";
  fixture.control.mockImplementation(async ({ action }) => {
    if (action.kind === "stop") fixture.phase = "stopped";
    return original({ action }) as never;
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    await page.getByRole("button", { name: "Start native preview" }).click();
    await expect.element(page.getByTestId("native-viewer")).toBeVisible();
    await page.getByRole("button", { name: "Stop native app" }).click();
    await expect.poll(() => document.querySelector('[data-testid="native-viewer"]')).toBeNull();
    await expect.element(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
    await expect.poll(() => fixture.phase).toBe("stopped");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    fixture.control.mockImplementation(original);
    fixture.phase = "launched";
  }
});

test("ignores a late stop response after a new preview starts", async () => {
  const original = fixture.control.getMockImplementation()!;
  let finishStop: (() => void) | undefined;
  fixture.phase = "launched";
  fixture.control.mockImplementation(async ({ action }) => {
    if (action.kind !== "stop") return original({ action }) as never;
    await new Promise<void>((resolve) => {
      finishStop = resolve;
    });
    const result = await original({ action });
    return { ...result, state: { ...result.state, phase: "stopped" } } as never;
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    await page.getByRole("button", { name: "Start native preview" }).click();
    await expect.element(page.getByTestId("native-viewer")).toBeVisible();
    await page.getByRole("button", { name: "Stop native app" }).click();
    await expect.poll(() => Boolean(finishStop)).toBe(true);
    await page.getByRole("button", { name: "Start native preview" }).click();
    await expect.element(page.getByTestId("native-viewer")).toBeVisible();
    await act(async () => finishStop?.());
    expect(container.textContent).not.toContain("Stopped");
    await expect.element(page.getByTestId("native-viewer")).toBeVisible();
  } finally {
    fixture.control.mockImplementation(original);
    await act(async () => root.unmount());
    container.remove();
  }
});

test("guides host setup and refreshes missing prerequisites without starting a build", async () => {
  const original = fixture.control.getMockImplementation()!;
  let ready = false;
  fixture.control.mockImplementation(async ({ action }) => {
    if (action.kind !== "inspect") return original({ action }) as never;
    return {
      ok: true,
      inventory: {
        targets: [
          {
            id: "ios-app",
            platform: "ios",
            label: "iOS app",
            variants: ["debug"],
            schemes: ["Amble"],
          },
        ],
        requirements: [
          {
            id: "xcode",
            label: "Xcode",
            status: ready ? "ready" : "missing",
            detail: "Install full Xcode.",
          },
        ],
        setupRequired: !ready,
      },
    } as never;
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    await expect.element(page.getByRole("button", { name: "Start native preview" })).toBeDisabled();
    await page.getByRole("button", { name: "Review native preview setup" }).click();
    await expect
      .element(page.getByText("Use a Mac with full Xcode.", { exact: false }))
      .toBeVisible();
    const priorStarts = fixture.control.mock.calls.filter(
      ([input]) => input.action.kind === "start",
    ).length;
    ready = true;
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect.element(page.getByRole("button", { name: "Start native preview" })).toBeEnabled();
    expect(
      fixture.control.mock.calls.filter(([input]) => input.action.kind === "start").length,
    ).toBe(priorStarts);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    fixture.control.mockImplementation(original);
  }
});

test("shows setup remediation when a native project has no selectable scheme", async () => {
  const original = fixture.control.getMockImplementation()!;
  fixture.control.mockResolvedValue({
    ok: true,
    inventory: {
      targets: [],
      requirements: [
        {
          id: "ios-shared-scheme",
          platform: "ios",
          label: "Shared iOS scheme",
          status: "missing",
          detail: "Share an application scheme in Xcode.",
        },
      ],
      setupRequired: true,
    },
  } as never);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    await expect
      .element(page.getByText("Share an application scheme in Xcode.", { exact: false }))
      .toBeVisible();
    await page.getByRole("button", { name: "Review native preview setup" }).click();
    await expect
      .element(page.getByText("Use a Mac with full Xcode.", { exact: false }))
      .toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    fixture.control.mockImplementation(original);
  }
});

test("renders sanitized failure diagnostics and never renders raw error text", async () => {
  fixture.phase = "failed";
  fixture.code = "NATIVE_IOS_BUILD_FAILED";
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    await expect.poll(() => document.body.textContent ?? "").toContain("iOS app");
    await page.getByRole("button", { name: "Start native preview" }).click();
    await expect.poll(() => document.body.textContent ?? "").toContain("NATIVE_IOS_BUILD_FAILED");
    await expect.poll(() => document.body.textContent ?? "").toContain("The native build failed.");
    expect(document.body.textContent).not.toContain("/private");
    expect(document.body.textContent).not.toContain("secret-token");
  } finally {
    root.unmount();
    fixture.phase = "launched";
    fixture.code = undefined;
  }
});

test("ignores a pending build status after cancellation", async () => {
  const original = fixture.control.getMockImplementation()!;
  let finishStatus: (() => void) | undefined;
  fixture.phase = "building";
  fixture.control.mockImplementation(async ({ action }) => {
    if (action.kind === "status") {
      await new Promise<void>((resolve) => {
        finishStatus = resolve;
      });
      const result = await original({ action });
      return { ...result, state: { ...result.state, phase: "launched" } } as never;
    }
    if (action.kind === "stop") fixture.phase = "stopped";
    return original({ action }) as never;
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    await page.getByRole("button", { name: "Start native preview" }).click();
    await expect.poll(() => Boolean(finishStatus)).toBe(true);
    await page.getByRole("button", { name: "Cancel native preview" }).click();
    await expect.poll(() => container.textContent).toContain("Stopped");
    await act(async () => finishStatus?.());
    expect(container.textContent).toContain("Stopped");
    expect(container.textContent).not.toContain("Running");
    expect(container.querySelector('[data-testid="native-viewer"]')).toBeNull();
  } finally {
    fixture.control.mockImplementation(original);
    fixture.phase = "launched";
    await act(async () => root.unmount());
    container.remove();
  }
});

test("reopens the viewer after a rebuild status", async () => {
  fixture.phase = "building";
  let statusCalls = 0;
  const inspect = fixture.control.getMockImplementation()!;
  fixture.control.mockImplementation(async ({ action }: { action: { kind: string } }) => {
    if (action.kind === "inspect") return inspect({ action: { kind: "inspect" } }) as never;
    statusCalls++;
    return {
      ok: true,
      state: {
        projectId: "project-a",
        workspaceId: "workspace-a",
        targetId: "ios-app",
        revision: statusCalls,
        phase: statusCalls === 1 ? "building" : "launched",
      },
    };
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewStartPanel
          serverId="host-a"
          workspaceId="workspace-a"
          projectId="project-a"
        />,
      ),
    );
    await expect.poll(() => document.body.textContent ?? "").toContain("iOS app");
    await page.getByRole("button", { name: "Start native preview" }).click();
    await expect.poll(() => statusCalls).toBeGreaterThan(0);
    expect(document.querySelector('[data-testid="native-viewer"]')).toBeNull();
    await expect.poll(() => statusCalls).toBeGreaterThan(1);
    await expect.element(page.getByTestId("native-viewer")).toBeVisible();
  } finally {
    root.unmount();
    fixture.phase = "launched";
    fixture.control.mockImplementation(inspect);
  }
});
