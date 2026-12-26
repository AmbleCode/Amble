import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";

const fixture = vi.hoisted(() => ({
  config: { appendSystemPrompt: "Keep tasks scoped to the selected project." } as Record<
    string,
    unknown
  >,
  patchConfig: vi.fn(async () => structuredClone(fixture.config)),
  connected: true,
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
  useHosts: () => [{ serverId: "host", label: "Host" }],
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: fixture.config,
    isLoading: false,
    patchConfig: fixture.patchConfig,
  }),
}));
vi.mock("./agent-tools-row", () => ({
  HostAgentToolsRow: () => <div data-testid="tools-row-stub" />,
}));
vi.mock("@/agent-skills", () => ({
  AgentSkillsSection: () => <div data-testid="agent-skills-stub" />,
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

import { HostToolsPage } from "./host-page";

let root: ReturnType<typeof createRegistriesRoot> | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  fixture.config = { appendSystemPrompt: "Keep tasks scoped to the selected project." };
  fixture.patchConfig.mockClear().mockImplementation(async () => structuredClone(fixture.config));
  fixture.connected = true;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

async function render() {
  await page.viewport(900, 500);
  container = document.createElement("div");
  container.style.padding = "24px";
  document.body.append(container);
  root = createRegistriesRoot(container);
  await act(async () =>
    root!.render(
      <div>
        <HostToolsPage serverId="host" />
      </div>,
    ),
  );
}

test("the Tools & prompts instruction editor saves and resets the host prompt", async () => {
  await render();
  expect(container?.querySelector('[data-testid="tools-row-stub"]')).not.toBeNull();
  expect(container?.querySelector('[data-testid="agent-skills-stub"]')).not.toBeNull();

  await page.getByTestId("host-page-append-system-prompt-edit").click();
  const input = page.getByTestId("host-page-append-system-prompt-input");
  await input.fill("Delegate independent tasks, then review results.");
  await page.getByTestId("host-page-append-system-prompt-reset").click();
  await expect.element(input).toHaveValue("Keep tasks scoped to the selected project.");

  await input.fill("Delegate independent tasks, then review results.");
  await page.getByTestId("host-page-append-system-prompt-save").click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({
    appendSystemPrompt: "Delegate independent tasks, then review results.",
  });
});
