// Browser evidence for the Amble Routing list in the real theme: reorder by drag and by button,
// the empty and failure states, long names, and the 390px compact layout. Fixtures use the real
// controller with a fake host client so the saved order is observable.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";

vi.mock("lucide-react-native", async () => import("lucide-react"));

const themeHost = vi.hoisted(() => ({ name: "light" as "light" | "dark" }));

vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const theme = () => (themeHost.name === "dark" ? darkTheme : lightTheme);
  const lazy = (styles: unknown) =>
    new Proxy(
      {},
      {
        get: (_target, key) => (styles as (theme: unknown) => object)(theme())[key as never],
        has: (_target, key) => key in (styles as (theme: unknown) => object)(theme()),
        ownKeys: () => Reflect.ownKeys((styles as (theme: unknown) => object)(theme())),
        getOwnPropertyDescriptor: (_target, key) => ({
          ...Object.getOwnPropertyDescriptor((styles as (theme: unknown) => object)(theme()), key),
          configurable: true,
        }),
      },
    );
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: themeHost.name, setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? lazy(styles) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: unknown) => object;
      } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("@/constants/layout", async () => {
  const { useWindowDimensions } = await import("react-native");
  const actual = await vi.importActual<Record<string, unknown>>("@/constants/layout");
  return {
    ...actual,
    isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
    useIsCompactFormFactor: () => useWindowDimensions().width < 720,
  };
});
vi.mock("react-i18next", async () => {
  const { ambleRoutingResources } = await import("@/i18n/resources/amble-routing");
  const t = (key: string, options?: Record<string, string | number>) => {
    const value = key
      .replace(/^ambleRouting\./, "")
      .split(".")
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part],
        ambleRoutingResources.en,
      );
    if (typeof value !== "string") return key;
    return value.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(options?.[name] ?? ""));
  };
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({ t }),
  };
});

import { AmbleRoutingPanel } from "./amble-routing-panel";
import { createRoutingController } from "./routing-controller";
import { CATALOG, createFakeClient, describeConnection, makeSnapshot } from "./test-fixtures";
import { AmbleRoutingError, type AmbleRoutingUsageEntry } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Pointer drag with real mouse events: the list's sensor needs movement, not HTML5 drag events. */
async function dragBetween(source: HTMLElement, target: HTMLElement) {
  const center = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };
  const from = center(source);
  const to = center(target);
  const fire = (node: EventTarget, type: string, x: number, y: number) =>
    node.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }),
    );
  const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 30));
  fire(source, "mousedown", from.x, from.y);
  await pause();
  const steps = 12;
  for (let step = 1; step <= steps; step += 1) {
    fire(
      document,
      "mousemove",
      from.x + ((to.x - from.x) * step) / steps,
      from.y + ((to.y - from.y) * step) / steps,
    );
    await pause();
  }
  fire(document, "mouseup", to.x, to.y);
  await pause();
}

let mounted: { root: Root; container: HTMLElement } | null = null;

afterEach(async () => {
  if (!mounted) return;
  const { root, container } = mounted;
  await act(async () => root.unmount());
  container.remove();
  mounted = null;
});

async function mount(options: {
  width: number;
  theme?: "light" | "dark";
  client: ReturnType<typeof createFakeClient>;
  catalog?: typeof CATALOG;
}) {
  themeHost.name = options.theme ?? "dark";
  await page.viewport(options.width, 900);
  document.body.style.margin = "0";
  document.body.style.background = options.theme === "light" ? "#ffffff" : "#09090b";
  const container = document.createElement("div");
  container.style.width = `${options.width}px`;
  container.style.boxSizing = "border-box";
  container.style.padding = "24px";
  document.body.append(container);
  const root = createRoot(container);
  mounted = { root, container };
  const controller = createRoutingController({ client: options.client });
  await act(async () => {
    root.render(<AmbleRoutingPanel controller={controller} catalog={options.catalog ?? CATALOG} />);
    await controller.load();
  });
  return { controller, container };
}

const COOLING: AmbleRoutingUsageEntry[] = [
  {
    entryId: "a",
    providerId: "direct-key-work",
    status: "cooling_down",
    resetsAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
    reason: "rate",
  },
  {
    entryId: "b",
    providerId: "cli-account-claude",
    status: "cooling_down",
    reason: "authentication",
  },
];

async function shot(name: string) {
  // Let menu and press transitions finish so the capture shows the settled layout.
  await new Promise<void>((resolve) => setTimeout(resolve, 600));
  return page.screenshot({ path: `../../../../../../../output/amble-routing-ui/${name}.png` });
}

test.each([
  ["desktop", 1280],
  ["compact", 390],
] as const)("shows ordered entries with live status and no overflow (%s)", async (label, width) => {
  const client = createFakeClient({ usage: COOLING });
  const { container } = await mount({ width, client });
  await expect.element(page.getByTestId("amble-routing-row-a")).toBeVisible();
  await expect
    .element(page.getByTestId("amble-routing-status-a"))
    .toHaveTextContent(/Cooling down until/);
  await expect
    .element(page.getByTestId("amble-routing-status-b"))
    .toHaveTextContent("Needs attention: sign in again");
  await expect.element(page.getByTestId("amble-routing-status-c")).toHaveTextContent("Ready");
  await expect.element(page.getByText("Subscription login")).toBeVisible();
  await expect.element(page.getByTestId("amble-routing-return-to-top")).toBeVisible();
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  await shot(`${label}-dark-list`);
});

test("renders in the light theme", async () => {
  const client = createFakeClient({ usage: COOLING });
  await mount({ width: 1280, theme: "light", client });
  await expect.element(page.getByTestId("amble-routing-row-a")).toBeVisible();
  await shot("desktop-light-list");
});

test("moves an entry with the buttons and saves the new order", async () => {
  const client = createFakeClient({});
  await mount({ width: 1280, client });
  await expect.element(page.getByTestId("amble-routing-move-up-a")).toBeDisabled();
  await page.getByTestId("amble-routing-move-down-a").click();
  await expect
    .poll(() => client.saves.at(-1)?.list.entries.map((entry) => entry.id))
    .toEqual(["b", "a", "c"]);
  await expect.element(page.getByTestId("amble-routing-move-down-c")).toBeDisabled();
});

test("reorders by dragging a row's grip", async () => {
  const client = createFakeClient({});
  await mount({ width: 1280, client });
  const grip = page.getByTestId("amble-routing-grip-0");
  await expect.element(grip).toBeVisible();
  await dragBetween(
    grip.element() as HTMLElement,
    page.getByTestId("amble-routing-grip-2").element() as HTMLElement,
  );
  await expect
    .poll(() => client.saves.at(-1)?.list.entries.map((entry) => entry.id))
    .toEqual(["b", "c", "a"]);
});

test("turning an entry off saves it and shows Off instead of a live status", async () => {
  const client = createFakeClient({ usage: COOLING });
  await mount({ width: 1280, client });
  await page.getByTestId("amble-routing-toggle-a").click();
  await expect.poll(() => client.saves.at(-1)?.list.entries[0]?.enabled).toBe(false);
  await expect.element(page.getByTestId("amble-routing-status-a")).toHaveTextContent("Off");
});

const MODE_CATALOG = CATALOG.map((item) =>
  item.id === "cli-account-claude"
    ? {
        ...item,
        modes: [
          { id: "default", label: "Ask first" },
          { id: "bypassPermissions", label: "Bypass" },
        ],
      }
    : item,
);

test("sets a starting mode on one entry, saves it and can restore the provider default", async () => {
  const client = createFakeClient({});
  await mount({ width: 1280, client, catalog: MODE_CATALOG });
  // Only entries whose provider reports modes offer the picker.
  await expect.element(page.getByTestId("amble-routing-mode-trigger-a")).not.toBeInTheDocument();
  await expect
    .element(page.getByTestId("amble-routing-mode-trigger-b"))
    .toHaveTextContent("Provider default");
  await page.getByTestId("amble-routing-mode-trigger-b").click();
  await page.getByTestId("amble-routing-mode-option-b-bypassPermissions").click();
  await expect
    .poll(() => client.saves.at(-1)?.list.entries.find((entry) => entry.id === "b")?.defaultModeId)
    .toBe("bypassPermissions");
  await expect
    .element(page.getByTestId("amble-routing-mode-trigger-b"))
    .toHaveTextContent("Bypass");
  await shot("desktop-dark-starting-mode");
  expect(client.saves.at(-1)?.list.entries.find((entry) => entry.id === "c")).not.toHaveProperty(
    "defaultModeId",
  );
  await page.getByTestId("amble-routing-mode-trigger-b").click();
  await page.getByTestId("amble-routing-mode-option-b-provider-default").click();
  await expect
    .poll(() => client.saves.at(-1)?.list.entries.find((entry) => entry.id === "b"))
    .not.toHaveProperty("defaultModeId");
});

test("removes an entry and keeps the empty state clear", async () => {
  const client = createFakeClient({
    snapshot: makeSnapshot({
      entries: [{ id: "only", providerId: "direct-key-work", modelId: "gpt-5" }],
    }),
  });
  await mount({ width: 1280, client });
  await page.getByTestId("amble-routing-remove-only").click();
  await expect.element(page.getByText("Add your first model")).toBeVisible();
  await shot("desktop-dark-empty");
});

test("starts empty with a single clear next action", async () => {
  const client = createFakeClient({ snapshot: makeSnapshot({ entries: [], connections: [] }) });
  await mount({ width: 390, client });
  await expect.element(page.getByTestId("amble-routing-empty")).toBeVisible();
  await expect.element(page.getByTestId("amble-routing-add-open")).toBeVisible();
  await shot("compact-dark-empty");
});

test("wraps long names without overflowing a phone", async () => {
  const longName = "Production deployment key for the research and analysis team account";
  const catalog = structuredClone(CATALOG);
  catalog[0]!.label = longName;
  catalog[0]!.models = [
    { id: "gpt-5", label: "GPT-5 with an exceptionally long descriptive label" },
  ];
  const client = createFakeClient({});
  const { container } = await mount({ width: 390, client, catalog });
  await expect.element(page.getByText(/Production deployment key/).first()).toBeVisible();
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  await shot("compact-dark-long-names");
});

test("shows the host's manual-only policy for a second subscription login", async () => {
  const entries = [
    { id: "a", providerId: "cli-account-claude", modelId: "sonnet" },
    { id: "b", providerId: "cli-account-claude-2", modelId: "sonnet" },
  ];
  const client = createFakeClient({
    snapshot: makeSnapshot({
      entries,
      connections: [
        describeConnection(entries[0]!),
        {
          ...describeConnection(entries[1]!),
          autoRotation: "manual-only",
          policyNote: "Only one Claude login is switched to automatically.",
        },
      ],
    }),
  });
  await mount({ width: 1280, client });
  await expect.element(page.getByText("Manual only")).toBeVisible();
  await expect
    .element(page.getByTestId("amble-routing-policy-b"))
    .toHaveTextContent("Only one Claude login is switched to automatically.");
  await expect
    .element(page.getByTestId("amble-routing-login-warning"))
    .toHaveTextContent("Amble won't switch between them automatically");
});

test("always shows the paid-accounts notice, with no way to dismiss it", async () => {
  const client = createFakeClient({});
  const { container } = await mount({ width: 390, client });
  const notice = page.getByRole("note");
  await expect.element(notice).toBeVisible();
  await expect.element(notice).toHaveTextContent("Use only accounts you own and pay for");
  await expect
    .element(notice)
    .toHaveTextContent("You're responsible for following each provider's terms");
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(page.getByRole("button", { name: /dismiss|close|hide/i }).query()).toBeNull();
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  await shot("compact-dark-notice");
});

test.each([
  ["offline", "Can't reach this computer"],
  ["denied", "Routing is managed by people with Full Access"],
  ["failed", "Couldn't load routing"],
] as const)("shows a distinct %s state with no list controls", async (kind, title) => {
  const client = createFakeClient({ loadError: new AmbleRoutingError(kind) });
  await mount({ width: 1280, client });
  await expect.element(page.getByText(title)).toBeVisible();
  expect(page.getByTestId("amble-routing-list").query()).toBeNull();
  expect(page.getByTestId("amble-routing-empty").query()).toBeNull();
});

test("restores the list and explains when a save is refused", async () => {
  const client = createFakeClient({ saveError: () => new AmbleRoutingError("denied") });
  await mount({ width: 1280, client });
  await page.getByTestId("amble-routing-move-down-a").click();
  await expect
    .element(page.getByTestId("amble-routing-save-error"))
    .toHaveTextContent("Only people with Full Access can change routing");
  await expect.element(page.getByTestId("amble-routing-move-up-a")).toBeDisabled();
});

test("marks the active entry and shows host warnings beside the entries they name", async () => {
  const client = createFakeClient({
    activeEntryId: "b",
    snapshot: makeSnapshot({
      warnings: [
        {
          code: "LYRE_ROUTING_COPILOT_MULTIPLE",
          message: "GitHub allows one person only one free Copilot account.",
          entryIds: ["a", "c"],
        },
      ],
    }),
  });
  await mount({ width: 390, client });
  await expect.element(page.getByTestId("amble-routing-status-b")).toHaveTextContent("Active");
  await expect.element(page.getByTestId("amble-routing-status-a")).toHaveTextContent("Ready");
  await expect
    .element(page.getByTestId("amble-routing-warning-a"))
    .toHaveTextContent("one free Copilot account");
  expect(page.getByTestId("amble-routing-warning-b").query()).toBeNull();
  await expect.element(page.getByTestId("amble-routing-warning-c")).toBeVisible();
  await shot("compact-dark-active-warnings");
});

test("asks before adding a second key of a service and a new service", async () => {
  const client = createFakeClient({});
  await mount({ width: 1280, client });
  await page.getByTestId("amble-routing-add-open").click();
  await page.getByTestId("amble-routing-connection-trigger").click();
  await page.getByTestId("amble-routing-connection-option-direct-key-home").click();
  await page.getByTestId("amble-routing-model-trigger").click();
  await page.getByTestId("amble-routing-model-option-gpt-5").click();
  await expect.element(page.getByTestId("amble-routing-separate-accounts")).toBeVisible();
  await expect
    .element(
      page.getByText("I own this account and its provider's terms allow me to use it this way."),
    )
    .toBeVisible();
  await expect.element(page.getByTestId("amble-routing-add-submit")).toBeDisabled();
  await shot("desktop-dark-second-key-confirmation");
  await page.getByTestId("amble-routing-separate-accounts").click();
  await expect.element(page.getByTestId("amble-routing-add-submit")).toBeEnabled();
  await page.getByTestId("amble-routing-add-submit").click();
  await expect
    .poll(() => client.saves.at(-1)?.list.entries.at(-1)?.providerId)
    .toBe("direct-key-home");
});

test("names the entry in each row control", async () => {
  const client = createFakeClient({});
  await mount({ width: 1280, client });
  await expect.element(page.getByRole("button", { name: "Move GPT-5 down" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Remove Sonnet" })).toBeVisible();
});

test("shows a recovery message beside an empty list when the host quarantined the file", async () => {
  const client = createFakeClient({
    snapshot: {
      ...makeSnapshot({ entries: [], connections: [] }),
      diagnostic: { code: "LYRE_ROUTING_LIST_QUARANTINED", message: "Moved to a backup." },
    } as never,
  });
  await mount({ width: 390, client });
  await expect
    .element(page.getByTestId("amble-routing-diagnostic"))
    .toHaveTextContent("The saved routing list couldn't be read");
  await expect
    .element(page.getByTestId("amble-routing-diagnostic"))
    .toHaveTextContent("Moved to a backup.");
  await expect.element(page.getByTestId("amble-routing-empty")).toBeVisible();
  await shot("compact-dark-quarantined");
});

test("shows the host's message, not its code, on a failed load", async () => {
  const client = createFakeClient({
    loadError: new AmbleRoutingError("failed", "unreadable", "LYRE_ROUTING_UNAVAILABLE"),
  });
  await mount({ width: 1280, client });
  await expect
    .element(page.getByTestId("amble-routing-state-detail"))
    .toHaveTextContent("unreadable");
});

test("asks for the separate-accounts confirmation on a second login too", async () => {
  const client = createFakeClient({});
  await mount({ width: 1280, client });
  await page.getByTestId("amble-routing-add-open").click();
  await page.getByTestId("amble-routing-connection-trigger").click();
  await page.getByTestId("amble-routing-connection-option-cli-account-claude-2").click();
  await page.getByTestId("amble-routing-model-trigger").click();
  await page.getByTestId("amble-routing-model-option-sonnet").click();
  await expect.element(page.getByTestId("amble-routing-separate-accounts")).toBeVisible();
  await expect.element(page.getByTestId("amble-routing-add-submit")).toBeDisabled();
});
