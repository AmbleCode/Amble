import React, { act } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { NativeSimulator } from "@getpaseo/protocol/native-preview-control";
import { createRegistriesRoot } from "@/core-actions/testing";
import { SimulatorsDock } from "./panel";

const fixture = vi.hoisted(() => ({
  connected: true,
  control: vi.fn(),
}));

vi.mock("@/runtime/host-runtime", async () => {
  const client = { nativePreview: { control: fixture.control } };
  return {
    ...(await import("../../../../test-stubs/host-runtime")),
    useHosts: () => [],
    useHostRuntimeClient: () => client,
    useHostRuntimeIsConnected: () => fixture.connected,
  };
});
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => true,
  useHostFeatureAvailability: () => true,
  useHostFeatureAvailabilityMap: () => new Map(),
  useHostFeatureMap: () => new Map(),
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, values?: { device?: string; count?: number }) => {
      const value = values?.device ?? values?.count;
      return value === undefined ? key : `${key} ${value}`;
    },
  }),
}));

function device(
  id: string,
  name: string,
  state: NativeSimulator["state"] = "off",
): NativeSimulator {
  return { id, platform: "ios", name, detail: "iOS 18.5", state, preview: false };
}

const running = device("max", "iPhone 16 Pro Max", "on");
const idle = Array.from({ length: 8 }, (_, index) => device(`idle-${index}`, `Idle ${index}`));
const answer = (simulators: NativeSimulator[]) => ({ result: { ok: true, simulators } });

beforeEach(() => {
  fixture.connected = true;
  fixture.control.mockReset();
  fixture.control.mockImplementation(async () => answer([running, ...idle]));
});

async function mount() {
  await page.viewport(1100, 800);
  const container = document.createElement("div");
  container.style.cssText = "display:flex;justify-content:flex-end;height:760px";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const render = (open = true) =>
    act(async () =>
      root.render(
        <SimulatorsDock
          serverId="host"
          workspaceId="workspace"
          hostLabel="Studio Mac"
          open={open}
          wide
          onClose={vi.fn()}
        />,
      ),
    );
  const remove = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  await render();
  return { render, remove };
}

const actions = () => fixture.control.mock.calls.map(([input]) => input.action.kind);
const button = (name: string) => page.getByRole("button", { name, exact: true });

test("lists devices, keeps the rest behind Show all and keeps what was typed on Back", async () => {
  const panel = await mount();
  try {
    await expect.element(page.getByText("iPhone 16 Pro Max")).toBeVisible();
    await expect.element(page.getByText("Idle 5")).toBeVisible();
    await expect.element(page.getByText("Idle 6")).not.toBeInTheDocument();
    await button("simulators.showAll 8").click();
    await expect.element(page.getByText("Idle 7")).toBeVisible();

    await button("simulators.settingsFor iPhone 16 Pro Max").click();
    await expect.element(page.getByTestId("simulator-settings-max")).toBeVisible();
    const link = page.getByRole("textbox", { name: "simulators.link" });
    await link.fill("trail://lake");
    await expect.element(button("simulators.allow")).toBeDisabled();
    await button("simulators.title").click();
    await expect.element(page.getByText("Idle 7")).toBeVisible();
    await button("simulators.settingsFor iPhone 16 Pro Max").click();
    await expect.element(link).toHaveValue("trail://lake");
    // Looking at devices and opening their settings changes nothing.
    expect(new Set(actions())).toEqual(new Set(["simulators"]));
  } finally {
    await panel.remove();
  }
});

test("a late list answer never undoes a newer one", async () => {
  const panel = await mount();
  try {
    await expect.element(page.getByText("iPhone 16 Pro Max")).toBeVisible();
    let release = () => {};
    fixture.control.mockImplementation(async ({ action }) => {
      if (action.kind !== "simulators") return answer([{ ...running, state: "off" }]);
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return answer([running]);
    });
    // Closing and reopening asks for the list again; that answer is now held back.
    await panel.render(false);
    await panel.render(true);
    await button("simulators.turnOff").click();
    await expect.element(button("simulators.turnOn")).toBeVisible();
    await act(async () => release());
    await expect.element(button("simulators.turnOn")).toBeVisible();
    await expect.element(button("simulators.turnOff")).not.toBeInTheDocument();
    expect(fixture.control).toHaveBeenCalledWith({
      workspaceId: "workspace",
      action: { kind: "simulator-power", deviceId: "max", power: "off" },
    });
  } finally {
    await panel.remove();
  }
});

test("stops asking while it is closed and asks again on return", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const panel = await mount();
  try {
    await expect.poll(() => actions().length).toBe(1);
    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    await expect.poll(() => actions().length).toBe(2);
    await panel.render(false);
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(actions()).toHaveLength(2);
    await panel.render(true);
    await expect.poll(() => actions().length).toBe(3);
  } finally {
    await panel.remove();
    vi.useRealTimers();
  }
});

test.each([
  { state: "empty", code: null, text: "simulators.none" },
  { state: "refused", code: "NATIVE_TARGET_DENIED", text: "simulators.denied" },
  { state: "failed", code: "NATIVE_PREVIEW_BUSY", text: "simulators.loadFailed" },
])("an $state list says so", async ({ code, text }) => {
  fixture.control.mockImplementation(async () =>
    code ? { result: { ok: false, code } } : answer([]),
  );
  const panel = await mount();
  try {
    await expect.element(page.getByText(text)).toBeVisible();
    if (code) await expect.element(page.getByText("simulators.none")).not.toBeInTheDocument();
  } finally {
    await panel.remove();
  }
});
