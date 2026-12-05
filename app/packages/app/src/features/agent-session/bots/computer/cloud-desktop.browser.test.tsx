import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotCloudDesktop } from "./cloud-desktop";
import type { BotCloudDesktopPort } from "./cloud-desktop-model";

vi.mock("react-i18next", async () => {
  const { botsComputerPaneResources } =
    await import("../../../../i18n/resources/bots-computer-pane");
  // Catalog keys resolve to the English text, as the app shows it; other text passes through.
  const resolve = (key: string) =>
    key
      .split(".")
      .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], {
        botsComputerPane: botsComputerPaneResources.en,
      });
  return {
    useTranslation: () => ({
      t: (key: string) => (typeof resolve(key) === "string" ? (resolve(key) as string) : key),
    }),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: typeof lightTheme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof lightTheme, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});

function mount(node: React.ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return () => act(() => root.unmount());
}
const NOT_RUNNING = { state: "unavailable" as const, reason: "NO_RUNTIME" as const };

const port = (over: Partial<BotCloudDesktopPort> = {}): BotCloudDesktopPort => {
  let running = true;
  return {
    ensure: vi.fn(async () =>
      running ? { state: "running" as const, sessionId: "s" } : NOT_RUNNING,
    ),
    status: vi.fn(async () =>
      running ? { state: "running" as const, sessionId: "s" } : NOT_RUNNING,
    ),
    open: vi.fn(async () => ({ ok: true as const, url: "https://example.test/d" })),
    preview: vi.fn(async () => null),
    stop: vi.fn(async () => {
      running = false;
      return NOT_RUNNING;
    }),
    ...over,
  };
};

test("unsupported host never claims a desktop and makes no request", async () => {
  const p = port();
  const un = mount(<BotCloudDesktop supported={false} online active port={p} />);
  await expect
    .element(
      page.getByText("This computer cannot give Bots a cloud desktop yet. Update Amble on it."),
    )
    .toBeVisible();
  expect(p.ensure).not.toHaveBeenCalled();
  expect(page.getByText("Open desktop").elements()).toHaveLength(0);
  un();
});

test("supported host requests once and offers Open desktop when running", async () => {
  const p = port();
  const un = mount(<BotCloudDesktop supported online active port={p} />);
  await expect.element(page.getByText("Open desktop")).toBeVisible();
  expect(p.ensure).toHaveBeenCalledTimes(1);
  un();
});

test("Stop asks the host to stop the desktop and reports the stopped state", async () => {
  const p = port();
  const un = mount(<BotCloudDesktop supported online active port={p} />);
  await page.getByRole("button", { name: "Stop desktop", exact: true }).click();
  expect(p.stop).toHaveBeenCalledTimes(1);
  await expect.element(page.getByText("The cloud desktop is stopped.")).toBeVisible();
  expect(page.getByText("Open desktop").elements()).toHaveLength(0);
  un();
});

test("a failed Stop keeps the running desktop and says so", async () => {
  const p = port({
    stop: vi.fn(async () => {
      throw new Error("offline");
    }),
  });
  const un = mount(<BotCloudDesktop supported online active port={p} />);
  await page.getByRole("button", { name: "Stop desktop", exact: true }).click();
  await expect.element(page.getByRole("alert")).toBeVisible();
  un();
});

test("gate failure shows its reason and no Open desktop", async () => {
  const blocked = async () => ({
    state: "unavailable" as const,
    reason: "WEB_ACCESS_OFF" as const,
  });
  const p = port({ ensure: vi.fn(blocked), status: vi.fn(blocked) });
  const un = mount(<BotCloudDesktop supported online active port={p} />);
  await expect.element(page.getByText(/Turn on Web Access/)).toBeVisible();
  expect(page.getByText("Open desktop").elements()).toHaveLength(0);
  un();
});

test("hidden panel makes no request", async () => {
  const p = port();
  const un = mount(<BotCloudDesktop supported online active={false} port={p} />);
  expect(p.ensure).not.toHaveBeenCalled();
  expect(p.status).not.toHaveBeenCalled();
  un();
});

// The starting request can fail or time out after the host finished starting the machine. The
// section must go on to the real state instead of staying on Starting.
test("a failed starting request still reaches the running state", async () => {
  const p = port({
    ensure: vi.fn(async () => {
      throw new Error("timeout");
    }),
  });
  const un = mount(<BotCloudDesktop supported online active port={p} />);
  await expect.element(page.getByText("Open desktop")).toBeVisible();
  expect(page.getByText("Starting the Bot’s cloud desktop…").elements()).toHaveLength(0);
  un();
});

test("the Open desktop action is offered only for an https takeover URL", async () => {
  const p = port({
    open: vi.fn(async () => ({ ok: true as const, url: "http://example.test/d" })),
  });
  const un = mount(<BotCloudDesktop supported online active port={p} />);
  await page.getByText("Open desktop").click();
  await expect.element(page.getByRole("alert")).toBeVisible();
  un();
});
