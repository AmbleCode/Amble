import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { BotRuntimeRequest, BotRuntimeResult } from "@getpaseo/protocol/bot-runtime";
import { BotsRuntimeControls, formatRuntimeUpdatedAt } from "./controls";
import { createBotsRuntimeModel } from "./model";

const appearance = vi.hoisted(() => ({ dark: false }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (appearance.dark ? darkTheme : lightTheme);
  type Theme = ReturnType<typeof theme>;
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((value: Theme) => Record<string, unknown>)) =>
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
      mapping?: (value: Theme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (value: Theme, rt?: object) => object;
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

test.each([
  [1440, false],
  [320, true],
] as const)("Bots pause reports per-computer acknowledgements at %ipx", async (width, dark) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.dark = dark;
  await page.viewport(width, 780);
  let result: BotRuntimeResult = {
    paused: false,
    revision: 0,
    updatedAt: 0,
    durability: "confirmed",
    cleanup: [],
  };
  const request = vi.fn(async (_hostId: string, query: BotRuntimeRequest) => {
    if (query.action === "set_paused")
      result = { ...result, paused: query.paused, revision: result.revision + 1 };
    return result;
  });
  let id = 0;
  const model = createBotsRuntimeModel({
    request,
    storage: { load: () => null, save: () => {} },
    newId: () => `change-${++id}`,
  });
  model.setHosts([
    {
      hostId: "online",
      name: "Primary computer with a long display name",
      online: true,
      supported: true,
    },
    { hostId: "offline", name: "Offline computer", online: false, supported: true },
    { hostId: "old", name: "Previous-version computer", online: true, supported: false },
  ]);
  const container = document.createElement("div");
  container.style.width = "100%";
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
    model.dispose();
  });
  await act(async () => root.render(<BotsRuntimeControls model={model} active={false} />));
  expect(request).not.toHaveBeenCalled();
  await expect
    .element(page.getByRole("button", { name: "Pause Bots", exact: true }))
    .toBeDisabled();
  await act(async () => root.render(<BotsRuntimeControls model={model} />));
  await expect.element(page.getByText("Running", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pause Bots", exact: true }).click();
  await expect.element(page.getByText("Paused", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText("Offline · change not confirmed", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Update this computer for Bots pause support", { exact: true }))
    .toBeVisible();
  expect(request.mock.calls.every(([hostId]) => hostId === "online")).toBe(true);
  await page.getByRole("button", { name: "Resume Bots", exact: true }).click();
  await expect.element(page.getByText("Running", { exact: true })).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
});

test("a rejected resume is announced and keeps the confirmed paused state", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1024, 800);
  const loaded: BotRuntimeResult = {
    paused: true,
    revision: 4,
    updatedAt: 1_700_000_000_000,
    durability: "confirmed",
    cleanup: [],
  };
  const request = vi.fn(async (_hostId: string, query: BotRuntimeRequest) => {
    if (query.action === "set_paused") throw new Error("BOT_RUNTIME_DENIED");
    return loaded;
  });
  let id = 0;
  const model = createBotsRuntimeModel({
    request,
    storage: { load: () => null, save: () => {} },
    newId: () => `change-${++id}`,
  });
  model.setHosts([{ hostId: "online", name: "Primary computer", online: true, supported: true }]);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
    model.dispose();
  });
  await act(async () => root.render(<BotsRuntimeControls model={model} />));
  await expect.element(page.getByText("Paused", { exact: true })).toBeVisible();
  expect(container.textContent).toContain("Revision 4");
  const resume = page.getByRole("button", { name: "Resume Bots", exact: true });
  await resume.click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("botsSettings.activityDenied");
  // The control reports failure and still shows what actually persisted.
  expect(container.textContent).toContain("Paused · change failed · retry available");
  expect(container.textContent).toContain("Revision 4");
  expect(container.textContent).toContain(formatRuntimeUpdatedAt(loaded.updatedAt));
  expect(container.textContent).not.toContain("Running");
  await expect.element(resume).not.toBeDisabled();
});

test("displayed revision and updatedAt come from the acknowledged state", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1024, 800);
  const loaded: BotRuntimeResult = {
    paused: true,
    revision: 7,
    updatedAt: 1_690_000_000_000,
    durability: "confirmed",
    cleanup: [],
  };
  const resumed: BotRuntimeResult = {
    paused: false,
    revision: 8,
    updatedAt: 1_695_000_000_000,
    durability: "confirmed",
    cleanup: [],
  };
  const request = vi.fn(async (_hostId: string, query: BotRuntimeRequest) =>
    query.action === "set_paused" ? resumed : loaded,
  );
  let id = 0;
  const model = createBotsRuntimeModel({
    request,
    storage: { load: () => null, save: () => {} },
    newId: () => `change-${++id}`,
  });
  model.setHosts([{ hostId: "online", name: "Primary computer", online: true, supported: true }]);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
    model.dispose();
  });
  await act(async () => root.render(<BotsRuntimeControls model={model} />));
  await expect.element(page.getByText("Paused", { exact: true })).toBeVisible();
  expect(container.textContent).toContain("Revision 7");
  expect(container.textContent).toContain(formatRuntimeUpdatedAt(loaded.updatedAt));
  await page.getByRole("button", { name: "Resume Bots", exact: true }).click();
  await expect.element(page.getByText("Running", { exact: true })).toBeVisible();
  expect(container.textContent).toContain("Revision 8");
  expect(container.textContent).toContain(formatRuntimeUpdatedAt(resumed.updatedAt));
  expect(container.textContent).not.toContain(formatRuntimeUpdatedAt(loaded.updatedAt));
});

test("a change in flight disables the pause and resume button", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1024, 800);
  const loaded: BotRuntimeResult = {
    paused: true,
    revision: 2,
    updatedAt: 1_690_000_000_000,
    durability: "confirmed",
    cleanup: [],
  };
  let release!: (result: BotRuntimeResult) => void;
  const request = vi.fn(async (_hostId: string, query: BotRuntimeRequest) => {
    if (query.action === "set_paused")
      return await new Promise<BotRuntimeResult>((resolve) => {
        release = resolve;
      });
    return loaded;
  });
  let id = 0;
  const model = createBotsRuntimeModel({
    request,
    storage: { load: () => null, save: () => {} },
    newId: () => `change-${++id}`,
  });
  model.setHosts([{ hostId: "online", name: "Primary computer", online: true, supported: true }]);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
    model.dispose();
  });
  await act(async () => root.render(<BotsRuntimeControls model={model} />));
  await expect.element(page.getByText("Paused", { exact: true })).toBeVisible();
  const toggle = page.getByTestId("bot-runtime-toggle");
  await expect.element(toggle).toHaveTextContent("Resume Bots");
  await toggle.click();
  await expect.element(toggle).toBeDisabled();
  await act(async () => release({ ...loaded, paused: false, revision: 3 }));
  await expect.element(toggle).not.toBeDisabled();
  await expect.element(toggle).toHaveTextContent("Pause Bots");
  expect(request.mock.calls.filter(([, query]) => query.action === "set_paused")).toHaveLength(1);
});

test("a computer that withholds Bots from a password connection says how to get them", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const model = createBotsRuntimeModel({
    newId: () => "id",
    storage: { load: async () => null, save: async () => {} },
    request: vi.fn(),
  });
  await model.load();
  model.setHosts([
    { hostId: "lan", name: "Studio Mac", online: true, supported: false, needsPairing: true },
  ]);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
    model.dispose();
  });
  await act(async () => root.render(<BotsRuntimeControls model={model} />));
  await expect
    .element(
      page.getByText("Update this computer or pair this device to pause Bots", { exact: true }),
    )
    .toBeVisible();
});
