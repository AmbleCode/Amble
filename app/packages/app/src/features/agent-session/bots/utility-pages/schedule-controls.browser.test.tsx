import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { BotScheduleControls } from "./schedule-controls";
import { emptyDotsData, type Dot, type DotChat } from "../model";

const state = vi.hoisted(() => ({
  mode: "light",
  confirm: vi.fn(),
  runtimeSupported: true,
  client: {
    fetchAgent: vi.fn(),
    botRuntime: vi.fn(),
    getLastServerInfoMessage: () => ({ features: { botRuntime: state.runtimeSupported } }),
    scheduleInspect: vi.fn(),
    schedulePause: vi.fn(),
    scheduleResume: vi.fn(),
    scheduleRunOnce: vi.fn(),
    scheduleDelete: vi.fn(),
  },
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: state.confirm }));
vi.mock("@/components/schedules/schedule-form-sheet", () => ({
  ScheduleFormSheet: (props: { mode: string; serverId: string }) => (
    <div data-testid="schedule-form">{`${props.mode}:${props.serverId}`}</div>
  ),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getClient: () => state.client,
    getSnapshot: () => ({ connectionStatus: "connected" }),
  }),
  isHostRuntimeConnected: () => true,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name] ?? ""),
  }),
}));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const entries = [
    "Svg",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
    "Ellipse",
    "Defs",
    "ClipPath",
  ].map((name) => {
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(
        name === "ClipPath" ? "clipPath" : name.toLowerCase(),
        { ...props, "data-testid": testID },
        children,
      );
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  return { ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (state.mode === "dark" ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles:
          | Record<string, unknown>
          | ((value: ReturnType<typeof theme>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(theme())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (value: ReturnType<typeof theme>, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (value: ReturnType<typeof theme>, rt?: object) => object;
      }) {
        return (
          <Component
            {...props}
            {...mapping?.(theme(), { breakpoint: "md" })}
            {...uniProps?.(theme(), { breakpoint: "md" })}
          />
        );
      },
  };
});

const dot: Dot = { id: "dot", name: "Writer", instructions: "", spaceId: null };
const chat: DotChat = {
  draftId: "draft",
  dotId: "dot",
  serverId: "host",
  workspaceId: "work",
  agentId: "agent",
  pageId: null,
  title: "Chat",
  createdAt: 1,
};
const data = { ...emptyDotsData(), dots: [dot], chats: [chat] };
function schedule(status: "active" | "paused"): ScheduleSummary {
  return {
    id: "s1",
    name: "Heartbeat",
    prompt: "Go",
    cadence: { type: "every", everyMs: 900000 },
    target: { type: "agent", agentId: "agent" },
    status,
  } as ScheduleSummary;
}

async function mount(status: "active" | "paused", onChanged = vi.fn()) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  state.runtimeSupported = true;
  state.confirm.mockReset().mockResolvedValue(true);
  state.client.fetchAgent
    .mockReset()
    .mockResolvedValue({ agent: { id: "agent", workspaceId: "work" } });
  state.client.botRuntime.mockReset().mockResolvedValue({ durability: "confirmed" });
  for (const name of [
    "schedulePause",
    "scheduleResume",
    "scheduleRunOnce",
    "scheduleDelete",
  ] as const)
    state.client[name].mockReset().mockResolvedValue({ error: null });
  state.client.scheduleInspect
    .mockReset()
    .mockResolvedValue({ error: null, schedule: { ...schedule(status), runs: [] } });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <BotScheduleControls
        schedule={schedule(status)}
        serverId="host"
        dotId="dot"
        data={data}
        onChanged={onChanged}
      />,
    ),
  );
  return {
    onChanged,
    click: (name: string) =>
      act(async () => page.getByRole("button", { name, exact: true }).click()),
    done: async () => {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}

test("Pause sends one request and never registers the conversation", async () => {
  const view = await mount("active");
  try {
    await view.click("Pause");
    expect(state.client.schedulePause).toHaveBeenCalledExactlyOnceWith({ id: "s1" });
    expect(state.client.botRuntime).not.toHaveBeenCalled();
    expect(view.onChanged).toHaveBeenCalledOnce();
  } finally {
    await view.done();
  }
});

test("Resume and Run now register the exact conversation first; a registration failure blocks them", async () => {
  const view = await mount("paused");
  try {
    await view.click("Resume");
    expect(state.client.botRuntime).toHaveBeenCalledExactlyOnceWith({
      action: "enroll_agent",
      agentId: "agent",
      dotId: "dot",
    });
    expect(state.client.scheduleResume).toHaveBeenCalledExactlyOnceWith({ id: "s1" });
    await view.click("Run now");
    expect(state.confirm).toHaveBeenCalledOnce();
    expect(state.client.botRuntime).toHaveBeenCalledTimes(2);
    expect(state.client.scheduleRunOnce).toHaveBeenCalledExactlyOnceWith({ id: "s1" });
    state.client.botRuntime.mockRejectedValueOnce(new Error("BOT_RUNTIME_DENIED"));
    await view.click("Resume");
    expect(state.client.scheduleResume).toHaveBeenCalledOnce();
    await expect.element(page.getByRole("alert")).toBeVisible();
  } finally {
    await view.done();
  }
});

test("Run now is refused while a run is still active and Edit opens the schedule form", async () => {
  const view = await mount("active");
  try {
    state.client.scheduleInspect.mockResolvedValue({
      error: null,
      schedule: { ...schedule("active"), runs: [{ id: "r", status: "running", endedAt: null }] },
    });
    await view.click("Run now");
    expect(state.client.scheduleRunOnce).not.toHaveBeenCalled();
    expect(state.client.botRuntime).not.toHaveBeenCalled();
    await expect.element(page.getByRole("alert")).toBeVisible();
    await view.click("Edit");
    await expect.element(page.getByTestId("schedule-form")).toHaveTextContent("edit:host");
  } finally {
    await view.done();
  }
});

test("Delete asks first and a declined confirmation sends nothing", async () => {
  const view = await mount("active");
  try {
    state.confirm.mockResolvedValue(false);
    await view.click("Delete");
    expect(state.client.scheduleDelete).not.toHaveBeenCalled();
    state.confirm.mockResolvedValue(true);
    await view.click("Delete");
    expect(state.client.scheduleDelete).toHaveBeenCalledExactlyOnceWith({ id: "s1" });
  } finally {
    await view.done();
  }
});

const button = (name: string) => page.getByRole("button", { name, exact: true });

test.each([
  ["a lost reply", () => Promise.reject(new Error("socket closed"))],
  ["an error reply", () => Promise.resolve({ error: "failed" })],
])("%s blocks every change until the saved runs are inspected", async (_name, reply) => {
  const view = await mount("active");
  try {
    state.client.scheduleDelete.mockImplementationOnce(reply);
    await view.click("Delete");
    await expect.element(page.getByRole("alert")).toHaveTextContent("BOT_SCHEDULE_OUTCOME_UNKNOWN");
    for (const name of ["Pause", "Run now", "Edit", "Delete"])
      await expect.element(button(name)).toBeDisabled();
    // A failed inspection leaves the block in place.
    state.client.scheduleInspect.mockResolvedValueOnce({ error: "offline", schedule: null });
    await view.click("Inspect runs");
    await expect.element(button("Delete")).toBeDisabled();
    await view.click("Inspect runs");
    await expect.element(button("Delete")).toBeEnabled();
    await expect.element(page.getByText("No saved run receipts.")).toBeVisible();
    expect(state.client.scheduleDelete).toHaveBeenCalledOnce();
  } finally {
    await view.done();
  }
});

test("Inspect runs shows what each run's push notification came to", async () => {
  const view = await mount("active");
  try {
    state.client.scheduleInspect.mockResolvedValue({
      error: null,
      schedule: {
        ...schedule("active"),
        runs: [
          {
            id: "r1",
            status: "succeeded",
            startedAt: "2026-12-16T08:00:00.000Z",
            pushOutcome: { outcome: "delivered" },
          },
          {
            id: "r2",
            status: "succeeded",
            startedAt: "2026-12-16T09:00:00.000Z",
            pushOutcome: { outcome: "muted", reason: "notifications_off" },
          },
        ],
      },
    });
    await view.click("Inspect runs");
    await expect.element(page.getByTestId("bot-run-push-r1")).toHaveTextContent("Notified");
    await expect
      .element(page.getByTestId("bot-run-push-r2"))
      .toHaveTextContent("Not notified · Notifications off");
  } finally {
    await view.done();
  }
});

test("the block survives closing and reopening the schedule", async () => {
  const first = await mount("active");
  state.client.schedulePause.mockRejectedValueOnce(new Error("socket closed"));
  await first.click("Pause");
  await first.done();
  const second = await mount("active");
  try {
    await expect.element(button("Pause")).toBeDisabled();
    await second.click("Inspect runs");
    await expect.element(button("Pause")).toBeEnabled();
  } finally {
    await second.done();
  }
});
