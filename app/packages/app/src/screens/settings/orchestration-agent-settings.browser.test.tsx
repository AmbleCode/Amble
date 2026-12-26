import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";

const fixture = vi.hoisted(() => ({
  config: { mcp: { injectIntoAgents: true }, appendSystemPrompt: "" } as Record<string, unknown>,
  patchConfig: vi.fn(async () => ({})),
}));

vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed(props: Record<string, unknown>) {
        return React.createElement(Component, { ...props, ...mapping?.(lightTheme) });
      },
  };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: fixture.config,
    isLoading: false,
    patchConfig: fixture.patchConfig,
  }),
}));
vi.mock("react-i18next", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("react-i18next");
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  const t = (key: string) =>
    key
      .split(".")
      .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en) ??
    key;
  return { ...actual, useTranslation: () => ({ t }) };
});

import { OrchestrationAgentSettings } from "./orchestration-agent-settings";

let root: ReturnType<typeof createRegistriesRoot> | null = null;
let container: HTMLDivElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
});

async function render() {
  await page.viewport(900, 500);
  container = document.createElement("div");
  container.style.padding = "24px";
  document.body.append(container);
  root = createRegistriesRoot(container);
  await act(async () => root!.render(<OrchestrationAgentSettings serverId="host" />));
}

const card = () => document.querySelector('[data-testid="agent-reply-delivery-card"]');

test("a computer that does not report the reply setting does not offer it", async () => {
  await render();
  expect(card()).toBeNull();
});

test("shows the computer's subagent reply setting", async () => {
  fixture.config = { ...fixture.config, agentReplyDelivery: "steer" };
  await render();
  expect(card()?.textContent).toContain("Subagent replies");
  expect(card()?.textContent).toContain("Steer");
  await page.screenshot({ path: "./__screenshots__/subagent-replies.png" });
});

test("the switch defaults to Ask when enabled", async () => {
  fixture.config = { orchestration: { workerPermissionLevel: null } };
  fixture.patchConfig.mockClear();
  await render();
  expect(document.querySelector('[data-testid="orchestration-permissions-level"]')).toBeNull();
  await page.getByRole("switch", { name: "Set subagent permissions" }).click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({
    orchestration: { workerPermissionLevel: "ask" },
  });
});

test("Full access displays the warning and can be switched off", async () => {
  fixture.config = { orchestration: { workerPermissionLevel: "full" } };
  fixture.patchConfig.mockClear();
  await render();
  expect(
    document.querySelector('[data-testid="orchestration-permissions"]')?.textContent,
  ).toContain("Subagents can edit files and run commands without routine approval.");
  await page.getByRole("switch", { name: "Set subagent permissions" }).click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({
    orchestration: { workerPermissionLevel: null },
  });
});

test("changing the startup level saves the chosen level", async () => {
  fixture.config = { orchestration: { workerPermissionLevel: "ask" } };
  fixture.patchConfig.mockClear();
  await render();
  await page.getByRole("button", { name: "Starting permission level: Ask" }).click();
  await page.getByRole("menuitem", { name: "Full access", exact: true }).click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({
    orchestration: { workerPermissionLevel: "full" },
  });
});
