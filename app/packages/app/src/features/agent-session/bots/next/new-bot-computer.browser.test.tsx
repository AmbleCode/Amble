// New Bot's computer picker: the computer picked is the one the Bot is made on.
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { type Theme } from "@/styles/theme";
import {
  type HostRuntimeConnectionStatus,
  useHostRuntimeConnectionStatus,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { dotsRepository } from "../device-store";
import { emptyDotsData } from "../model";
import { bindSeamHost, type SeamClient } from "../seams/host";
import { NewBotModal } from "./create-modals";
import { GUIDED_START_INSTRUCTIONS } from "./guided-start";
import { createNamedBot } from "./new-bot";

// Spies, not a factory: a factory that imports the original never finishes, because the original's
// own imports lead back to the module being mocked, and the file hangs before its first test.
vi.mock("@/runtime/host-runtime", { spy: true });
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => palettes.darkTheme;
  return {
    ...original,
    // The test runner keeps the runtime at one breakpoint: read it from the window, as a phone would.
    useUnistyles: () => ({
      theme: theme(),
      rt: { ...original.useUnistyles().rt, breakpoint: window.innerWidth < 600 ? "xs" : "md" },
    }),
    UnistylesRuntime: { ...original.UnistylesRuntime, getTheme: () => theme() },
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(styles(theme()), key),
            ownKeys: () => Reflect.ownKeys(styles(theme())),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(styles(theme()), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("react-i18next", () => {
  const translation = {
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? "")),
  };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("../mascot", () => ({
  DotMascot: () => React.createElement("div", { style: { width: 64, height: 64 } }),
}));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

let cleanup: (() => Promise<void>) | null = null;

function computer(serverId: string, label: string, status: HostRuntimeConnectionStatus = "online") {
  return { serverId, label, status };
}

/** The computers this device has saved, held still between renders as the real store holds them. */
function saveComputers(...saved: ReturnType<typeof computer>[]) {
  const hosts = saved.map(({ serverId, label }) => ({
    serverId,
    label,
    appearance: { icon: "auto", color: null },
    connections: [],
    preferredConnectionId: null,
  })) as unknown as ReturnType<typeof useHosts>;
  const statuses = new Map(saved.map((entry) => [entry.serverId, entry.status]));
  vi.mocked(useHosts).mockReturnValue(hosts);
  vi.mocked(useHostRuntimeConnectionStatuses).mockReturnValue(statuses);
  vi.mocked(useHostRuntimeConnectionStatus).mockImplementation(
    (serverId) => statuses.get(serverId) ?? "offline",
  );
}

function answers(serverId: string, botSync: boolean | undefined) {
  return [
    serverId,
    { serverInfo: { permissions: ["daemon.manage"], features: { botSync } } },
  ] as const;
}

async function open(width = 1440) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  const container = document.createElement("div");
  container.style.height = "900px";
  document.body.style.background = "#101214";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const seamClient = { getLastServerInfoMessage: () => null } as unknown as SeamClient;
  bindSeamHost({ serverId: "desk", client: seamClient, nameNewBot: createNamedBot });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <BottomSheetModalProvider>
          <SharedScreenTheme>
            <NewBotModal close={() => undefined} />
          </SharedScreenTheme>
        </BottomSheetModalProvider>
      </QueryClientProvider>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

const create = () => page.getByRole("button", { name: "Create" });
const made = () => dotsRepository.getSnapshot().data.dots.at(-1);

beforeEach(async () => {
  await dotsRepository.load();
  dotsRepository.change(() => emptyDotsData());
  saveComputers(
    computer("desk", "Desk PC"),
    computer("laptop", "Laptop"),
    computer("old", "Old server"),
    computer("studio", "Studio Mac", "offline"),
  );
  useSessionStore.setState({
    sessions: Object.fromEntries([
      answers("desk", true),
      answers("laptop", true),
      answers("old", undefined),
    ]) as never,
  });
});

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  bindSeamHost(null);
  useSessionStore.setState({ sessions: {} });
  vi.unstubAllGlobals();
});

describe("New Bot's computer", () => {
  it("Get to know me first adds the questions and leaves a first message unsent", async () => {
    await open(390);
    await page.getByPlaceholder("Research").fill("Planner");
    await page.getByTestId("bot-guided-start").click();
    const shots = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
    if (shots) await page.screenshot({ path: `${shots}/new-bot-guided-phone.png` });
    await create().click();
    await expect.poll(() => made()?.instructions).toBe(GUIDED_START_INSTRUCTIONS);
    await expect
      .poll(() => dotsRepository.getSnapshot().data.tasks[made()!.id])
      .toBe("Get to know me. Ask me your questions.");
    expect(dotsRepository.getSnapshot().data.chats).toEqual([]);
  });

  it("starts on the current computer and makes the Bot on the one picked", async () => {
    await open();
    await page.getByPlaceholder("Research").fill("Planner");
    await expect.element(page.getByTestId("bots-new-bot-computer")).toHaveTextContent("Desk PC");
    await page.getByTestId("bots-new-bot-computer").click();
    await expect
      .element(page.getByText("Update Amble on this computer to use Bots."))
      .toBeVisible();
    await expect.element(page.getByText("Offline", { exact: true })).toBeVisible();
    await page
      .getByRole("option", { name: /^Old server/ })
      .or(page.getByRole("button", { name: /^Old server/ }))
      .click({ force: true });
    await expect.element(page.getByTestId("bots-new-bot-computer")).toHaveTextContent("Desk PC");
    await page
      .getByRole("option", { name: "Laptop" })
      .or(page.getByRole("button", { name: "Laptop" }))
      .click();
    await expect.element(page.getByTestId("bots-new-bot-computer")).toHaveTextContent("Laptop");
    await create().click();
    await expect.poll(() => made()?.computerBinding?.serverId).toBe("laptop");
  });

  it("shows the picker on a phone", async () => {
    await open(390);
    await expect.element(page.getByTestId("bots-new-bot-computer")).toHaveTextContent("Desk PC");
  });

  it.each([1440, 390])("is a selector with a single computer at %ipx", async (width) => {
    saveComputers(computer("desk", "Desk PC"));
    await open(width);
    await expect.element(page.getByTestId("bots-new-bot-computer")).toHaveTextContent("Desk PC");
    await expect.element(page.getByText("Chats, files and schedules stay here.")).toBeVisible();
    await page.getByTestId("bots-new-bot-computer").click();
    await expect
      .element(
        page
          .getByRole("option", { name: "Desk PC", exact: true })
          .or(page.getByRole("button", { name: "Desk PC", exact: true })),
      )
      .toBeVisible();
  });

  it("keeps Create off only until a name is typed, and makes the Bot on the default", async () => {
    await open();
    await expect.element(page.getByTestId("bots-new-bot-computer")).toHaveTextContent("Desk PC");
    await expect.element(create()).toBeDisabled();
    await page.getByPlaceholder("Research").fill("Planner");
    await expect.element(create()).toBeEnabled();
    await create().click();
    await expect.poll(() => made()?.computerBinding?.serverId).toBe("desk");
  });

  it("says why, and does not create, when no computer can take a Bot", async () => {
    saveComputers(computer("studio", "Studio Mac", "offline"));
    await open();
    await page.getByPlaceholder("Research").fill("Planner");
    await expect.element(page.getByText("Offline", { exact: true })).toBeVisible();
    await expect.element(create()).toBeDisabled();
  });
});
