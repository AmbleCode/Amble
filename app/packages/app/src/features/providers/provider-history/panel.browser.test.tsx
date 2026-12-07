import React, { act, createElement, StrictMode, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ProviderHistoryPanel } from "./panel";
import type { ProviderHistoryClient } from "./model";

import { i18n } from "@/i18n/i18next";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { replaceProviderSnapshotIcons } from "@/data/provider-icons";

const fixture = vi.hoisted(() => ({ theme: "light", fontScale: 1, width: 1280 }));
const picker = vi.hoisted(() => ({ pickFiles: vi.fn() }));
// The native asset registry is unavailable in Vite; shipped SVG marks remain real.
vi.mock("expo-asset", () => ({ Asset: { fromModule: (uri: string) => ({ uri }) } }));
// Replace only native SVG hosts: shipped brand paths and snapshot XML remain the source.
vi.mock("react-native-svg", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const host =
    (tag: string) =>
    ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) =>
      createElement(tag, props, children);
  const renderXmlElement = (element: Element): React.ReactElement =>
    createElement(
      element.localName,
      Object.fromEntries(Array.from(element.attributes, ({ name, value }) => [name, value])),
      Array.from(element.children, (child, key) =>
        React.cloneElement(renderXmlElement(child), { key }),
      ),
    );
  return {
    ...actual,
    default: host("svg"),
    Circle: actual.Circle,
    Svg: host("svg"),
    Path: host("path"),
    SvgXml: ({ xml, ...props }: { xml: string } & Record<string, unknown>) =>
      React.cloneElement(
        renderXmlElement(new DOMParser().parseFromString(xml, "image/svg+xml").documentElement),
        props,
      ),
  };
});
vi.mock("@/hooks/use-file-picker", () => ({ useFilePicker: () => picker }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
// Native registration is replaced; all palettes, font/spacing tokens and controls are shipped owners.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => {
    const theme = fixture.theme === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.fontScale]),
      ),
    } as typeof theme;
  };
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});
vi.mock("expo-router", () => ({
  usePathname: () => "/",
  router: { push: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
}));

const mounts: { container: HTMLDivElement; root: Root }[] = [];
function mount(client: ProviderHistoryClient, readiness: "ready" | "unsupported" = "ready") {
  replaceProviderSnapshotIcons("computer-one", [
    {
      provider: "custom",
      iconSvg:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 4h16v16H4z" fill="currentColor" /></svg>',
    },
  ]);
  const container = document.createElement("div");
  container.dataset.testid = "provider-history-surface";
  Object.assign(container.style, {
    width: `${Math.min(fixture.width, 560)}px`,
    boxSizing: "border-box",
    padding: "16px",
    background: fixture.theme === "dark" ? "#18181b" : "#fff",
  });
  document.body.append(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      <StrictMode>
        <ProviderHistoryPanel
          active
          client={client}
          scopeKey="computer-one"
          serverId="computer-one"
          providers={[
            { provider: "codex", label: "Codex" },
            { provider: "claude", label: "Claude Code" },
            {
              provider: "custom",
              label: "A separate account with a very long descriptive app name for enlarged text",
            },
          ]}
          readiness={readiness}
          onDone={vi.fn()}
          onImportFile={vi.fn()}
        />
      </StrictMode>,
    ),
  );
  mounts.push({ container, root });
  return container;
}
beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  for (const { root, container } of mounts.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  fixture.theme = "light";
  fixture.fontScale = 1;
  fixture.width = 1280;
  replaceProviderSnapshotIcons("computer-one", []);
});
function row(id: string, cwd: string) {
  return {
    providerId: "codex",
    providerHandleId: id,
    cwd,
    providerLabel: "Codex",
    title: id,
    firstPromptPreview: null,
    lastPromptPreview: null,
    lastActivityAt: "2026-10-01T10:00:00Z",
  };
}
test("one app choice adds all discovered conversations using their original folders", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ entries: [row("one", "/projects/one"), row("two", "/projects/two")] })
    .mockResolvedValue({ entries: [] });
  const add = vi.fn().mockResolvedValue({ id: "added" });
  mount({
    fetchRecentProviderSessions: fetch,
    importAgent: add,
  } as unknown as ProviderHistoryClient);
  expect(fetch).not.toHaveBeenCalled();
  await page.getByTestId("provider-history-app-codex").click();
  await expect.poll(() => add.mock.calls.length).toBe(2);
  await expect
    .poll(() => document.querySelector('[data-testid="provider-history-progress"]')?.textContent)
    .toContain("Available history added");
  expect(add.mock.calls.map(([value]) => value.cwd)).toEqual(["/projects/one", "/projects/two"]);
});
test("old hosts gate automatic import while consumer availability is honest", async () => {
  const fetch = vi.fn();
  const add = vi.fn();
  mount(
    { fetchRecentProviderSessions: fetch, importAgent: add } as unknown as ProviderHistoryClient,
    "unsupported",
  );
  await expect.element(page.getByTestId("provider-history-app-codex")).toBeDisabled();
  await page.getByTestId("provider-history-chatgpt").click();
  await expect
    .element(page.getByTestId("provider-history-consumer-unavailable"))
    .toHaveTextContent("does not give Amble access");
  expect(fetch).not.toHaveBeenCalled();
  expect(add).not.toHaveBeenCalled();
});

test("brand icons retain keyboard names, history kind and separate account identity", async () => {
  const fetch = vi.fn().mockResolvedValue({ entries: [] });
  const container = mount({
    fetchRecentProviderSessions: fetch,
    importAgent: vi.fn(),
  } as unknown as ProviderHistoryClient);
  expect(container.textContent).toContain("Coding sessions");
  expect(container.textContent).toContain("Web and app chats");
  const codex = page.getByRole("button", { name: "Codex", exact: true });
  const chatgpt = page.getByRole("button", { name: "ChatGPT", exact: true });
  expect(codex.element().querySelector("svg")).not.toBeNull();
  expect(chatgpt.element().querySelector("svg")).not.toBeNull();
  expect(codex.element().textContent).toBe("Codex");
  expect(chatgpt.element().textContent).toBe("ChatGPT");
  const custom = page.getByTestId("provider-history-app-custom");
  await expect.element(custom).toHaveTextContent("A separate account");
  expect(custom.element().querySelector('path[d="M4 4h16v16H4z"]')).not.toBeNull();
  await userEvent.keyboard("{Tab}");
  await expect.element(codex).toHaveFocus();
  await expect
    .element(page.getByTestId("provider-history-app-codex-hint"))
    .toHaveTextContent("Codex");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => fetch.mock.calls.length).toBe(1);
  expect(fetch.mock.calls[0]?.[0].providers).toEqual(["codex"]);
  await chatgpt.click();
  await expect
    .element(page.getByTestId("provider-history-consumer-unavailable"))
    .toHaveTextContent("ChatGPT");
  expect(fetch).toHaveBeenCalledTimes(1);
});
for (const theme of ["light", "dark"])
  for (const width of [320, 1280]) {
    test(`provider choice and recovery fit ${theme} ${width}px at enlarged text`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      fixture.fontScale = 1.5;
      await page.viewport(width, 1000);
      const fetch = vi
        .fn()
        .mockResolvedValueOnce({
          entries: [row("one", "/projects/one"), row("two", "/projects/two")],
        })
        .mockResolvedValue({ entries: [row("two", "/projects/two")] });
      const add = vi
        .fn()
        .mockResolvedValueOnce({ id: "one" })
        .mockRejectedValue(new Error("redacted private detail"));
      const container = mount({
        fetchRecentProviderSessions: fetch,
        importAgent: add,
      } as unknown as ProviderHistoryClient);
      const check = () => {
        expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
        for (const icon of container.querySelectorAll("svg")) {
          expect(icon.getBoundingClientRect().width).toBeGreaterThanOrEqual(40);
          expect(icon.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
        }
        for (const control of container.querySelectorAll<HTMLElement>('[role="button"]')) {
          expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(
            container.getBoundingClientRect().right + 1,
          );
          expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(
            CONTROL_HEIGHTS.sm.xs,
          );
        }
      };
      check();
      await page
        .getByTestId("provider-history-surface")
        .screenshot({ path: `.vitest-screenshots/provider-history-${theme}-${width}-choose.png` });
      await page.getByTestId("provider-history-app-codex").click();
      await expect
        .poll(() => container.textContent)
        .toContain("Some history still needs attention");
      await expect.poll(() => container.textContent).toContain("1 conversation added to Amble");
      await expect.element(page.getByTestId("provider-history-done")).toHaveTextContent(/^Done$/);
      check();
      expect(container.textContent).not.toContain("redacted private");
      await page.getByTestId("provider-history-surface").screenshot({
        path: `.vitest-screenshots/provider-history-${theme}-${width}-recovery.png`,
      });
      await page.getByTestId("provider-history-chatgpt").click();
      check();
      await page.getByTestId("provider-history-surface").screenshot({
        path: `.vitest-screenshots/provider-history-${theme}-${width}-consumer.png`,
      });
    });
  }
