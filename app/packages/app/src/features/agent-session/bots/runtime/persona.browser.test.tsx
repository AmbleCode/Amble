import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { BotRuntimeResult } from "@getpaseo/protocol/bot-runtime";
import { BotsPersonaStatus, BotsPersonaStatusView } from "./persona";
import { BotsConversationPersona } from "../persona/index";
import { ACTIVITY_NOT_CHECKED_LABEL, type BotsPersonaObservation } from "./persona-state";
import type { BotsPersonaPorts } from "./persona-model";

const fixture = vi.hoisted(() => ({
  dark: false,
  allowed: true,
  visible: true,
  ports: null as BotsPersonaPorts | null,
  snapshot: {
    ready: true,
    data: {
      dots: [{ id: "researcher", name: "Amble Research" }],
      chats: [
        { dotId: "researcher", serverId: "host", workspaceId: "workspace", agentId: "agent" },
      ],
    },
  },
}));
vi.mock("../device-store", () => ({
  dotsRepository: {
    subscribe: () => () => {},
    getSnapshot: () => fixture.snapshot,
    load: async () => {},
  },
}));
vi.mock("@/hooks/use-app-visible", () => ({
  useAppVisible: () => fixture.visible,
  useAppActivelyVisible: () => fixture.visible,
}));
vi.mock("../access", () => ({ useDotsAccess: () => (fixture.allowed ? "allowed" : "viewer") }));
vi.mock("@/contexts/voice-context", () => ({ useVoiceOptional: () => null }));
vi.mock("./persona-host", () => ({
  createBotsPersonaPorts: () => {
    if (fixture.ports) return fixture.ports;
    throw new Error("Injected ports required for this fixture");
  },
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (fixture.dark ? darkTheme : lightTheme);
  type Theme = ReturnType<typeof theme>;
  return {
    StyleSheet: {
      create: (styles: (value: Theme) => Record<string, unknown>) =>
        new Proxy({}, { get: (_target, key: string) => styles(theme())[key] }),
    },
    withUnistyles: <T,>(Component: T): T => Component,
    UnistylesRuntime: {
      getTheme: () => theme(),
      setTheme: () => undefined,
      themeName: "light",
    },
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: "md" } }),
  };
});

test.each([
  [1440, false],
  [320, true],
] as const)(
  "persona keeps its real artwork across activity states at %ipx",
  async (width, dark) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    fixture.dark = dark;
    fixture.allowed = true;
    fixture.visible = true;
    await page.viewport(width, 780);
    let host: BotsPersonaObservation = {
      hostId: "host",
      name: "Computer",
      scope: "epoch1",
      online: true,
      supported: true,
      authorized: true,
      agents: ["idle"],
      callActive: false,
    };
    let result: BotRuntimeResult = {
      paused: false,
      revision: 1,
      updatedAt: 1,
      durability: "confirmed",
      cleanup: [],
    };
    const listeners = new Set<() => void>();
    const request = vi.fn(async () => result);
    const ports: BotsPersonaPorts = {
      read: () => [host],
      request,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: "100%",
      padding: "16px",
      boxSizing: "border-box",
      background: dark ? "#111111" : "#ffffff",
    });
    document.body.append(container);
    const root = createRoot(container);
    const props = {
      dotId: "researcher",
      name: "Researcher with a long specialist name",
      targets: [{ hostId: "host", agentIds: ["agent"] }],
      ports,
    };
    onTestFinished(async () => {
      await act(async () => root.unmount());
      container.remove();
    });
    await act(async () => root.render(<BotsPersonaStatus {...props} active={false} />));
    expect(request).not.toHaveBeenCalled();
    await act(async () => root.render(<BotsPersonaStatus {...props} />));
    await expect.element(page.getByText("Idle", { exact: true })).toBeVisible();
    await vi.waitFor(() =>
      expect(container.querySelector('[data-testid="bot-gradient-ball"]')).not.toBeNull(),
    );
    await act(async () => {
      host = { ...host, agents: ["working"] };
      for (const listener of listeners) listener();
    });
    await expect.element(page.getByText("Working", { exact: true })).toBeVisible();
    const mascot = container.querySelector('[data-testid="bot-persona-mascot"]')!;
    await vi.waitFor(() =>
      expect(Math.abs(new DOMMatrix(getComputedStyle(mascot).transform).m42)).toBeGreaterThan(0.1),
    );
    fixture.visible = false;
    await act(async () => root.render(<BotsPersonaStatus {...props} />));
    await vi.waitFor(() => expect(listeners.size).toBe(0));
    await vi.waitFor(() => expect(new DOMMatrix(getComputedStyle(mascot).transform).m42).toBe(0));
    fixture.visible = true;
    await act(async () => root.render(<BotsPersonaStatus {...props} />));
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    await act(async () => {
      result = { ...result, paused: true, revision: 2 };
      host = { ...host, agents: ["idle"] };
      for (const listener of listeners) listener();
    });
    await expect.element(page.getByText("Paused", { exact: true })).toBeVisible();
    expect(getComputedStyle(mascot).opacity).toBe("0.65");
    await vi.waitFor(() =>
      expect(Math.abs(new DOMMatrix(getComputedStyle(mascot).transform).m42)).toBeLessThan(0.01),
    );
    await page.screenshot({
      path: `../../../../../../../../output/bot-persona-centering-20261025/persona-${width}.png`,
      element: container,
    });
    await act(async () => root.render(<BotsPersonaStatus {...props} compact showName={false} />));
    expect(container.querySelector('[data-testid="bot-gradient-ball"]')).not.toBeNull();
    await act(async () => {
      host = { ...host, online: false };
      for (const listener of listeners) listener();
    });
    await expect.element(page.getByText("Offline", { exact: true })).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await act(async () => root.render(<BotsPersonaStatus {...props} active={false} />));
    expect(listeners.size).toBe(0);
    const count = request.mock.calls.length;
    await act(async () => {
      fixture.allowed = false;
      root.render(<BotsPersonaStatus {...props} />);
    });
    expect(container.textContent).toBe("");
    expect(request).toHaveBeenCalledTimes(count);
  },
);

test.each([
  [1440, false],
  [1440, true],
] as const)("conversation centers the Bot identity at %ipx (dark: %s)", async (width, dark) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.dark = dark;
  fixture.allowed = true;
  fixture.visible = true;
  fixture.snapshot.data.dots[0].name = "Amble Research";
  fixture.ports = {
    read: () => [
      {
        hostId: "host",
        name: "Computer",
        scope: "epoch1",
        online: true,
        supported: true,
        authorized: true,
        agents: ["idle"],
        callActive: false,
      },
    ],
    subscribe: () => () => {},
    request: async () => ({
      paused: false,
      revision: 1,
      updatedAt: 1,
      durability: "confirmed",
      cleanup: [],
    }),
  };
  await page.viewport(width, 780);
  const container = document.createElement("div");
  Object.assign(container.style, {
    display: "flex",
    flexDirection: "column",
    width: "100%",
    minHeight: "160px",
    background: dark ? "#111111" : "#ffffff",
  });
  document.body.append(container);
  const root = createRoot(container);
  const render = (readOnly = false) =>
    root.render(
      <BotsConversationPersona
        serverId="host"
        workspaceId="workspace"
        agentId="agent"
        active
        readOnly={readOnly}
      />,
    );
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
    fixture.ports = null;
  });
  await act(async () => render());
  await expect.element(page.getByText("Idle", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Amble Research", { exact: true })).toBeVisible();
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="bot-gradient-ball"]')).not.toBeNull(),
  );
  const checkCentered = () => {
    const bounds = container.getBoundingClientRect();
    const identity = container
      .querySelector('[data-testid="bot-persona-status"]')!
      .getBoundingClientRect();
    expect(
      Math.abs(identity.left + identity.width / 2 - bounds.left - bounds.width / 2),
    ).toBeLessThan(1);
    expect(identity.left).toBeGreaterThan(bounds.left);
    expect(identity.right).toBeLessThan(bounds.right);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  };
  checkCentered();
  await page.screenshot({
    path: `../../../../../../../output/bot-persona-centering-20261025/conversation-${width}-${dark ? "dark" : "light"}.png`,
    element: container,
  });
  fixture.snapshot = {
    ...fixture.snapshot,
    data: {
      ...fixture.snapshot.data,
      dots: [
        {
          id: "researcher",
          name: "Amble Research with a deliberately long specialist name that wraps on a phone",
        },
      ],
    },
  };
  await act(async () => render());
  checkCentered();
  await act(async () => render(true));
  expect(container.textContent).toBe("");
});

test("activity not checked is a quiet icon with a tooltip and keeps the bot centered", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.dark = false;
  await page.viewport(390, 780);
  const container = document.createElement("div");
  Object.assign(container.style, {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    width: "100%",
    padding: "16px",
    boxSizing: "border-box",
    background: "#ffffff",
  });
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  await act(async () =>
    root.render(
      <BotsPersonaStatusView
        dotId="researcher"
        name="Researcher"
        showName={false}
        snapshot={{ hosts: [], state: "unknown", label: ACTIVITY_NOT_CHECKED_LABEL }}
      />,
    ),
  );
  expect(container.textContent).not.toContain(ACTIVITY_NOT_CHECKED_LABEL);
  const trigger = page.getByRole("button", {
    name: ACTIVITY_NOT_CHECKED_LABEL,
    exact: true,
  });
  await expect.element(trigger).toBeVisible();
  const mascot = container.querySelector('[data-testid="bot-persona-mascot"]')!;
  const bounds = container.getBoundingClientRect();
  const mascotBounds = mascot.getBoundingClientRect();
  expect(
    Math.abs(mascotBounds.left + mascotBounds.width / 2 - bounds.left - bounds.width / 2),
  ).toBeLessThan(1);
  await trigger.hover();
  await expect.element(page.getByRole("tooltip")).toHaveTextContent(ACTIVITY_NOT_CHECKED_LABEL);
});

test.each([390, 320])(
  "compact conversations leave the Bot to the header at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    fixture.allowed = true;
    await page.viewport(width, 780);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    onTestFinished(async () => {
      await act(async () => root.unmount());
      container.remove();
    });
    await act(async () =>
      root.render(
        <BotsConversationPersona
          serverId="host"
          workspaceId="workspace"
          agentId="agent"
          active
          readOnly={false}
        />,
      ),
    );
    expect(container.childElementCount).toBe(0);
  },
);
