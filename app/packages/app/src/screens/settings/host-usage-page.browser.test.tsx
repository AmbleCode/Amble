import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";

const fixture = vi.hoisted(() => ({
  config: { autoContextHandoff: false } as Record<string, unknown>,
  patchConfig: vi.fn(async (patch: Record<string, unknown>) => patch),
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
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: fixture.config,
    isLoading: false,
    patchConfig: fixture.patchConfig,
  }),
}));
vi.mock("@/usage/host-usage-section", () => ({
  HostUsageSection: () => <div data-testid="usage-stub" />,
}));
vi.mock("@/features/routing/auto-restart", () => ({
  AutoRestartSection: () => null,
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

import { HostUsagePage } from "./host-page";

let root: ReturnType<typeof createRegistriesRoot> | null = null;
let container: HTMLDivElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

test("the Usage page shows the automatic context handoff switch, off by default", async () => {
  await page.viewport(900, 500);
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
  await act(async () => root!.render(<HostUsagePage serverId="host" />));

  const toggle = page.getByRole("switch", { name: "Automatic context handoff" });
  await expect.element(toggle).not.toBeChecked();
  expect(container.textContent).toContain("Conversation Continuity");
  await toggle.click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({ autoContextHandoff: true });
});
