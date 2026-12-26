import React, { act, useState } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsLearningSetup } from "./learning";
import type {
  BotLearningConfiguration,
  BotLearningRequest,
  BotLearningResult,
} from "@getpaseo/protocol/bot-learning";

const appearance = vi.hoisted(() => ({ mode: "light" }));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
}));

vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key,
  }),
}));

const target = {
  serverId: "computer",
  workspaceId: "workspace",
  agentId: "source",
  draftId: "draft",
  dotId: "dot",
};

function harness(initial: { configured: boolean; enabled: boolean }) {
  let enabled = initial.enabled;
  const configuration: BotLearningConfiguration = {
    dotId: "dot",
    revision: 1,
    learningAgentId: initial.configured ? "learner" : null,
    model: initial.configured ? { provider: "mock", model: "learning-model" } : null,
    scheduleId: initial.configured ? "schedule" : null,
  };
  const request = vi.fn(async (_server: string, input: BotLearningRequest) => {
    if (input.action !== "status") throw Error("unexpected request");
    return {
      type: "status",
      configuration,
      skills: [],
      schedule: configuration.scheduleId
        ? { id: "schedule", enabled, nextRunAt: enabled ? "2026-11-23T09:00:00Z" : null }
        : null,
    } as BotLearningResult;
  });
  const setScheduleEnabled = vi.fn(async (_target: unknown, _id: string, next: boolean) => {
    enabled = next;
  });
  const confirm = vi.fn(async (_input: { title: string; confirmLabel: string }) => true);
  const ports = {
    request,
    supports: () => true,
    listAgents: async () => [
      {
        id: "learner",
        label: "Independent learner",
        model: { provider: "mock", model: "learning-model" },
      },
    ],
    listSchedules: async () => [{ id: "schedule", label: "Nightly learning" }],
    setScheduleEnabled,
  };
  return { ports, setScheduleEnabled, confirm, request };
}

async function mount(h: ReturnType<typeof harness>) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  function Fixture() {
    const [props] = useState(() => ({
      target,
      ports: h.ports,
      confirm: h.confirm,
      notify: vi.fn(),
    }));
    return <BotsLearningSetup {...props} active />;
  }
  await act(async () => root.render(<Fixture />));
  return async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

test.each([
  [1440, "light"],
  [390, "dark"],
] as const)(
  "Learn from my chats is off and disabled until a learning conversation and schedule are saved at %ipx in %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1100);
    const h = harness({ configured: false, enabled: false });
    const unmount = await mount(h);
    try {
      const toggle = page.getByRole("switch", { name: "Learn from my chats" });
      await expect.element(toggle).toBeVisible();
      await expect.element(toggle).toBeDisabled();
      await expect
        .element(page.getByText(/choose a learning conversation and a schedule below/))
        .toBeVisible();
      expect(h.setScheduleEnabled).not.toHaveBeenCalled();
    } finally {
      await unmount();
      vi.unstubAllGlobals();
    }
  },
);

test.each([
  [1440, "light"],
  [390, "dark"],
] as const)(
  "Learn from my chats turns the saved schedule on after confirmation and off without it at %ipx in %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1100);
    const h = harness({ configured: true, enabled: false });
    const unmount = await mount(h);
    try {
      const toggle = page.getByRole("switch", { name: "Learn from my chats" });
      await expect.element(toggle).toBeEnabled();
      await expect.element(toggle).not.toBeChecked();
      await toggle.click();
      expect(h.confirm).toHaveBeenCalledTimes(1);
      expect(h.confirm.mock.calls[0]?.[0]).toMatchObject({
        title: "Learn from my chats?",
        confirmLabel: "Turn on",
      });
      await expect.poll(() => h.setScheduleEnabled.mock.calls.length).toBe(1);
      expect(h.setScheduleEnabled).toHaveBeenLastCalledWith(target, "schedule", true);
      await expect.element(toggle).toBeChecked();
      await expect.element(page.getByText(/It never approves anything itself/)).toBeVisible();
      await toggle.click();
      await expect.poll(() => h.setScheduleEnabled.mock.calls.length).toBe(2);
      expect(h.setScheduleEnabled).toHaveBeenLastCalledWith(target, "schedule", false);
      expect(h.confirm).toHaveBeenCalledTimes(1);
      await expect.element(toggle).not.toBeChecked();
    } finally {
      await unmount();
      vi.unstubAllGlobals();
    }
  },
);

test("declining the confirmation leaves the schedule unchanged", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 1000);
  const h = harness({ configured: true, enabled: false });
  h.confirm.mockResolvedValue(false);
  const unmount = await mount(h);
  try {
    await page.getByRole("switch", { name: "Learn from my chats" }).click();
    expect(h.confirm).toHaveBeenCalledTimes(1);
    expect(h.setScheduleEnabled).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("switch", { name: "Learn from my chats" }))
      .not.toBeChecked();
  } finally {
    await unmount();
    vi.unstubAllGlobals();
  }
});
