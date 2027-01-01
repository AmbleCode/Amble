import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { browserPressGuardResources } from "@/i18n/resources/browser-press-guard";
import type { BrowserPressGuardChange, BrowserPressGuardSettings } from "./model";
import { PressChoices } from "./choices";
import { AmblePermissionsSettingsSection } from "@/features/safety/amble-permissions";

const fixture = vi.hoisted(() => ({
  confirm: vi.fn(),
  permissions: vi.fn(async (input?: { on: boolean }) => ({ on: input?.on ?? true })),
}));

vi.mock("@/desktop/electron/host", () => ({
  getElectronHost: () => ({ remoteOwner: { amblePermissions: fixture.permissions } }),
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: () => true,
}));

vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("react-i18next", async (importOriginal) => {
  const { browserPressGuardResources: resources } =
    await import("@/i18n/resources/browser-press-guard");
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    useTranslation: () => ({
      t: (key: string) =>
        key
          .split(".")
          .slice(1)
          .reduce<unknown>(
            (node, part) => (node as Record<string, unknown>)?.[part],
            resources.en,
          ) ?? "Cancel",
    }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: typeof darkTheme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(darkTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});

const words = browserPressGuardResources.en;
const start: BrowserPressGuardSettings = {
  level: "ask",
  unasked: [],
  password: "scripts",
  code: "scripts",
  payments: "ask",
  always: [],
};

test.each([390, 1024])("each choice to stop asking is confirmed, at %ipx", async (width) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 1200);
  document.body.style.margin = "0";
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.backgroundColor = "#151a19";
  document.body.append(container);
  const root = createRoot(container);
  const onChange = vi.fn<(change: BrowserPressGuardChange) => void>();
  await act(async () =>
    root.render(
      <>
        <AmblePermissionsSettingsSection serverId="host-a" />
        <PressChoices settings={start} onChange={onChange} />
      </>,
    ),
  );
  const press = async (testId: string) => {
    const found = container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    expect(found, testId).not.toBeNull();
    // A switch row carries the testID; the control to press is inside it.
    const target = found!.querySelector<HTMLElement>('[role="switch"]') ?? found!;
    await act(async () => target.click());
  };
  const off = [
    ["amble-permissions-switch", words.master.warn],
    ["browser-press-card-script", words.warn.script],
    ["browser-press-card-send", words.warn.send],
    ["browser-press-card-upload", words.warn.upload],
    ["browser-press-card-delete", words.warn.delete],
    ["browser-press-card-keys", words.warn.keys],
    ["browser-press-payments-off", words.warn.payments],
    ["browser-press-field-off", words.warn.password],
    ["browser-press-ask-none", words.warn.all],
  ] as const;

  // Cancel changes nothing.
  fixture.confirm.mockResolvedValue(false);
  for (const [testId, message] of off) {
    fixture.confirm.mockClear();
    await press(testId);
    expect(fixture.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ message, defaultCancel: true, destructive: true }),
    );
  }
  expect(onChange).not.toHaveBeenCalled();
  expect(fixture.permissions).not.toHaveBeenCalledWith({ on: false });

  fixture.confirm.mockResolvedValue(true);
  await press("browser-press-payments-off");
  expect(onChange).toHaveBeenLastCalledWith({ payments: "off" });
  await press("browser-press-ask-none");
  expect(onChange).toHaveBeenLastCalledWith({ askAll: false });
  fixture.confirm.mockClear();
  await press("browser-press-ask-all");
  expect(onChange).toHaveBeenLastCalledWith({ askAll: true });
  expect(fixture.confirm).not.toHaveBeenCalled();

  expect(container.scrollWidth).toBeLessThanOrEqual(width);
  await page.screenshot({
    path: `../../../../.vitest-screenshots/browser-choices-${width}.png`,
    element: container,
  });
  await act(async () => root.unmount());
  container.remove();
});
