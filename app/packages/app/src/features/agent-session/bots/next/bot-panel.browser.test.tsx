// The Bot panel in Bots: Amble's long Bot settings form as a sidebar, with the places a
// Bot has outside it (routines, activity, memory, skills, apps) as rows of its own sections. These
// cases prove the form autosaves through the device Bots store, Delete keeps its question and its
// guarded removal, and every place opens in one step.
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { emptyDotsData, type Dot, type DotChat, type DotsData } from "../model";
import { ballChoiceId, ballSeedColors, ORB_PALETTES } from "../pets/look/bot-look";
import { OFFERED_PETS, petChoiceId } from "../pets/petdex";
import { requestBotsOwnerApprovals, supportsBotsOwnerApprovals } from "../host-capabilities";
import { BotPanel } from "./bot-panel";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const store = vi.hoisted(() => ({ data: null as unknown, snapshot: null as unknown, changes: 0 }));
const owners = vi.hoisted(() => ({
  confirm: vi.fn(async () => false),
  deleteSpecialist: vi.fn(async () => undefined),
  setSpaceAccess: vi.fn(async () => undefined),
  /** Space access the computer holds for the Owner to approve, and what was asked of it. */
  approvals: [] as unknown[],
  approvalRequests: [] as unknown[],
  /** The chat archive and delete the panel's ports hand to their own owners. */
  archiveChat: vi.fn(),
  deleteChat: vi.fn(),
  /** Rule suggestions waiting on the Bot's computer. */
  waitingRules: [] as unknown[],
  /** What the computer says about its agents (their archive state), as the chats list reads it. */
  agents: [] as unknown[],
}));

// A phone shows the chooser as a sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  // Every name the settings tree imports must exist, drawn or not.
  const names = [
    ..."Svg SvgXml Path Circle G Line Rect Polyline Polygon Ellipse".split(" "),
    ..."Defs LinearGradient RadialGradient Stop ClipPath".split(" "),
  ];
  const components = Object.fromEntries(
    names.map((name) => [
      name,
      ({ children, ...props }: React.SVGProps<SVGSVGElement>) =>
        react.createElement(name.toLowerCase(), props, children),
    ]),
  );
  // The shared stand-in supplies the elements these hand-made ones leave out (SvgUri and others).
  const stub = await vi.importActual<Record<string, unknown>>("react-native-svg");
  return { ...stub, ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const palettes = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  const breakpoint = () => (window.innerWidth < 576 ? "xs" : "lg");
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: breakpoint() } }),
    UnistylesRuntime: {
      themeName: appearance.mode,
      setTheme: () => undefined,
      getTheme: () => theme(),
    },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((value: unknown) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(theme())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (value: unknown) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: unknown) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) =>
      String(values.defaultValue ?? key).replace(/\{\{(\w+)\}\}/gu, (_match, name: string) =>
        String(values[name] ?? ""),
      ),
  }),
}));
vi.mock("@/hooks/use-aggregated-agents", () => ({
  useAggregatedAgents: () => ({ agents: owners.agents }),
}));
// Archive and delete of a chat have their own suites; here, what the new panel's ports hand them.
vi.mock("../chat-archive", () => ({ archiveBotsChat: owners.archiveChat }));
vi.mock("../chat-deletion", () => ({ deleteBotsChat: owners.deleteChat }));
// The run controls under the chats list have their own suites.
vi.mock("../check-ins", () => ({
  useCheckIns: () => ({}),
  CheckInsSection: () => null,
}));
vi.mock("../tracking", () => ({ TrackingSection: () => null }));
vi.mock("../../../events-and-schedules/event-triggers", () => ({
  useEventTriggerSlot: () => null,
}));
vi.mock("../bot-dock/use-bot-run-frequency", () => ({
  useBotRunFrequency: () => ({ refresh: () => undefined }),
}));
vi.mock("../bot-dock/run-frequency-section", () => ({ RunFrequencySection: () => null }));
vi.mock("@/components/schedules/schedule-form-sheet", () => ({ ScheduleFormSheet: () => null }));
// No computer is asked for its profiles here. The hook's own module is replaced, not the
// folder's barrel, whose imports lead back to itself.
vi.mock("@/agent-profiles/internal/use-agent-profiles", async () => ({
  ...(await vi.importActual<Record<string, unknown>>(
    "@/agent-profiles/internal/profile-write-queue",
  )),
  useAgentProfiles: () => ({ profiles: null, isSupported: false }),
}));
// The Bot's computer settings have their own suites; here, which Bot and chat they are given.
vi.mock("../computer/settings-host", () => ({
  BotComputerSettingsHost: (props: { dot: Dot; chat: DotChat | null; section?: string }) =>
    React.createElement(
      "div",
      {
        "data-testid": props.section === "rules" ? "fake-computer-rules" : "fake-computer-settings",
      },
      `${props.dot.id}:${props.chat?.draftId ?? "none"}`,
    ),
}));
// Import has its own suite; here, that the Bot panel mounts them for this Bot
// and its computer, and nothing else of the upkeep panels.
vi.mock("../hermes", () => ({
  BotsImportSection: (props: { serverId: string }) =>
    React.createElement("div", { "data-testid": "fake-import" }, props.serverId),
}));
// The device Bots store, in memory: every edit is one `change`.
vi.mock("../device-store", () => ({
  dotsRepository: {
    change: (update: (data: DotsData) => DotsData) => {
      store.data = update(store.data as DotsData);
      store.snapshot = null;
      store.changes += 1;
      return true;
    },
    // One snapshot per change, as the real store gives, so subscribers never loop.
    getSnapshot: () => (store.snapshot ??= { data: store.data, status: "saved", ready: true }),
    flush: async () => undefined,
    subscribe: () => () => undefined,
  },
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: owners.confirm }));
// The computer's owner approvals, as the pending Space row reads and answers them.
vi.mock("../host-capabilities", { spy: true });
// The guarded removal and Space grants are Amble's own page actions.
vi.mock("./bot-removal", () => ({
  framePageActions: () => ({
    deleteSpecialist: owners.deleteSpecialist,
    setSpaceAccess: owners.setSpaceAccess,
  }),
}));

vi.mock("../knowledge/corrections-host", () => {
  const port = {
    serverIds: ["host"],
    request: async () => ({
      enabled: true,
      problem: null,
      suggestions: owners.waitingRules,
      rules: [],
    }),
  };
  return { useBotCorrectionsPort: () => port };
});

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  owners.confirm.mockReset();
  owners.confirm.mockImplementation(async () => false);
  owners.deleteSpecialist.mockClear();
  owners.archiveChat.mockReset();
  owners.deleteChat.mockReset();
  owners.agents = [];
  owners.waitingRules = [];
  owners.approvals = [];
  owners.approvalRequests = [];
  vi.mocked(supportsBotsOwnerApprovals).mockReset();
  vi.mocked(requestBotsOwnerApprovals).mockReset();
  store.changes = 0;
  vi.unstubAllGlobals();
});

const writer: Dot = { id: "writer", name: "Writer", instructions: "", spaceId: null };

function sentChat(patch: Partial<DotChat> = {}): DotChat {
  return {
    draftId: "chat-1",
    dotId: "writer",
    pageId: null,
    title: "Launch note",
    createdAt: 1,
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent-1",
    ...patch,
  };
}

function device(patch: Partial<DotsData> = {}): DotsData {
  return { ...emptyDotsData(), dots: [writer], selectedDotId: "writer", ...patch };
}

async function mount(
  input: {
    data?: DotsData;
    dot?: Dot;
    group?: "computer" | "conversations";
    shownDraftId?: string | null;
  } = {},
  width = 1440,
  mode: "light" | "dark" = "light",
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = mode;
  await page.viewport(width, 900);
  const data = input.data ?? device();
  store.data = data;
  store.snapshot = null;
  const container = document.createElement("div");
  Object.assign(container.style, {
    height: "900px",
    width: `${Math.min(width, 360)}px`,
    display: "flex",
    flexDirection: "column",
  });
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const props = {
    close: vi.fn(),
    openChat: vi.fn(),
    chatGone: vi.fn(),
    showRoutines: vi.fn(),
    showUpkeep: vi.fn(),
    notify: vi.fn(),
  };
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <BottomSheetModalProvider>
          <BotPanel
            data={data}
            dot={input.dot ?? data.dots[0]!}
            hosts={[{ serverId: "host", label: "Studio Mac", available: true }]}
            shownDraftId={input.shownDraftId ?? null}
            group={input.group}
            groupKey={1}
            compact={width < 600}
            {...props}
          />
        </BottomSheetModalProvider>
      </QueryClientProvider>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return props;
}

/** A chat as the device store holds it now. */
function storedChat(draftId: string): DotChat | undefined {
  return (store.data as DotsData).chats.find((row) => row.draftId === draftId);
}

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

/** The places the sidebar leads to outside itself, in the order it draws them. */
function places(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-testid^="bots-next-bot-place-"]')].map(
    (row) => row.dataset.testid!.replace("bots-next-bot-place-", ""),
  );
}

async function openPage(name: string) {
  // A row with a value reads "Name, value".
  await page.getByRole("button", { name: new RegExp(`^${name}(,|$)`) }).click();
}

async function backToSettings() {
  await page.getByTestId("bot-settings-back").click();
}

const remembering: Dot = {
  ...writer,
  policy: { research: false, memory: true, connectedApps: false, learning: true },
};

describe("the Bot panel in the new layout", () => {
  for (const mode of ["light", "dark"] as const) {
    for (const width of [1440, 390]) {
      it(`${mode} ${width}px: opens all three settings pages and returns to the overview`, async () => {
        await mount({ data: device({ dots: [remembering], chats: [sentChat()] }) }, width, mode);
        await expect.element(page.getByLabelText("Specialist name")).not.toBeInTheDocument();
        await openPage("Profile");
        await expect.element(page.getByLabelText("Specialist name")).toHaveValue("Writer");
        await backToSettings();
        await openPage("Abilities");
        await expect.element(page.getByTestId("bot-settings-permissions")).toBeVisible();
        await expect.element(page.getByTestId("fake-computer-rules")).toBeVisible();
        expect(places()).toEqual(["memory", "skills"]);
        expect(testId("bots-next-skills-waiting")).toBeNull();
        await expect.element(page.getByTestId("bot-settings-computer")).toBeVisible();
        await backToSettings();
        await openPage("Sharing and work");
        await expect.element(page.getByTestId("bot-settings-chats")).toBeVisible();
        await backToSettings();
        // The model and profile are chosen in the composer.
        expect(testId("bot-settings-models")).toBeNull();
        await expect.element(page.getByRole("button", { name: "Done" })).not.toBeInTheDocument();
        expect(testId("bot-settings-close")).toBeNull();
        await expect.element(page.getByRole("button", { name: "Delete bot" })).toBeVisible();
      });
    }
  }

  for (const width of [1440, 390]) {
    it(`${width}px: a Space waiting for the Owner is answered on its row`, async () => {
      owners.approvals = [{ id: "ap1", spaceGrant: { botId: "writer", spaceIds: ["notes"] } }];
      const spaces = [{ id: "notes", name: "Notes", description: "" }];
      vi.mocked(supportsBotsOwnerApprovals).mockReturnValue(true);
      vi.mocked(requestBotsOwnerApprovals).mockImplementation(async (_serverId, request) => {
        owners.approvalRequests.push(request);
        if (request.action === "decide") owners.approvals = [];
        return { approvals: owners.approvals } as never;
      });
      await mount({ data: device({ spaces }) }, width);
      await openPage("Sharing and work");
      await page.getByTestId("space-grant-approve").click();
      await expect
        .poll(() => owners.approvalRequests)
        .toContainEqual({ action: "decide", approvalId: "ap1", decision: "approve" });
      await expect.element(page.getByTestId("space-grant-pending")).not.toBeInTheDocument();
    });
  }

  it("shows the count for a Bot with learning off, which can still have a waiting rule", async () => {
    owners.waitingRules = [{ id: "s1" }];
    await mount({ data: device({ chats: [sentChat()] }) }, 1440);
    await openPage("Abilities");
    await expect.element(page.getByTestId("bots-next-skills-waiting")).toBeVisible();
  });

  for (const width of [1440, 390]) {
    it(`${width}px: the Skills row carries a count only while something waits`, async () => {
      owners.waitingRules = [{ id: "s1" }];
      await mount({ data: device({ dots: [remembering], chats: [sentChat()] }) }, width);
      // Said on the overview too, so it is seen without opening the page.
      await expect.element(page.getByText("Suggested rules: 1")).toBeVisible();
      await page.screenshot({
        path: `../../../../../.vitest-screenshots/shots/${width === 390 ? "phone" : "desktop"}-badge-overview.png`,
        element: page.getByTestId("bots-next-bot-panel"),
      });
      await openPage("Abilities");
      await expect.element(page.getByTestId("bots-next-skills-waiting")).toHaveTextContent("1");
      await page.screenshot({
        path: `../../../../../.vitest-screenshots/shots/${width === 390 ? "phone" : "desktop"}-badge-skills-row.png`,
        element: page.getByTestId("bots-next-bot-panel"),
      });
    });
  }

  it("lists only the places a Bot with nothing sent yet has", async () => {
    await mount();
    await openPage("Abilities");
    expect(places()).toEqual([]);
    await backToSettings();
    await openPage("Sharing and work");
    expect(testId("bot-settings-chats")).toBeNull();
  });

  it("opens the existing routines and knowledge destinations", async () => {
    const props = await mount({ data: device({ dots: [remembering], chats: [sentChat()] }) });
    await openPage("Sharing and work");
    await page.getByRole("button", { name: "Routines", exact: true }).click();
    expect(props.showRoutines).toHaveBeenLastCalledWith("writer");
    await page.getByRole("button", { name: "Activity", exact: true }).click();
    expect(props.showUpkeep).toHaveBeenLastCalledWith("bot-activity", "writer");
    await backToSettings();
    await openPage("Abilities");
    for (const [name, place] of [
      ["Memory", "memory"],
      ["Skills", "skills"],
    ] as const) {
      const row = page.getByRole("button", { name, exact: true });
      (row.element() as HTMLElement).focus();
      await userEvent.keyboard("{Enter}");
      await expect.poll(() => props.showUpkeep.mock.lastCall).toEqual([place, "writer"]);
    }
  });

  it("offers Memories & research with memory and learning off", async () => {
    const props = await mount({ data: device({ chats: [sentChat()] }) });
    await openPage("Abilities");
    await page.getByTestId("bot-settings-memories-open").click();
    expect(props.showUpkeep).toHaveBeenLastCalledWith("memory", "writer");
  });

  it("links to the Bot's apps and tools in Settings", async () => {
    await mount({ data: device({ chats: [sentChat()] }) });
    await openPage("Abilities");
    await expect.element(page.getByTestId("bot-settings-connections-open")).toBeVisible();
  });

  it("ends with the import preview, on the Bot's computer", async () => {
    await mount({
      data: device({
        chats: [
          sentChat(),
          sentChat({ draftId: "chat-2", createdAt: 2, agentId: "agent-2" }),
          sentChat({ draftId: "other", dotId: "scout", agentId: "agent-scout" }),
        ],
      }),
    });
    await openPage("Profile");
    const form = testId("bot-settings-pane")!;
    await expect.element(page.getByTestId("fake-import")).toHaveTextContent("host");
    expect(form.contains(testId("fake-import"))).toBe(true);
    // After the form's own sections, not above them.
    const order = [...form.querySelectorAll("[data-testid]")].map((node) =>
      node.getAttribute("data-testid"),
    );
    expect(order.indexOf("fake-import")).toBeGreaterThan(order.indexOf("bot-settings-chats"));
  });

  it("opened at Computer, shows the Bot's computer settings for the chat shown beside it", async () => {
    await mount({
      data: device({
        chats: [sentChat(), sentChat({ draftId: "chat-2", createdAt: 2, agentId: "agent-2" })],
      }),
      group: "computer",
      shownDraftId: "chat-1",
    });
    await expect.element(page.getByTestId("fake-computer-settings")).toBeInTheDocument();
    expect(testId("fake-computer-settings")?.textContent).toBe("writer:chat-1");
  });

  it("R21 autosaves each edit to the device's Bots", async () => {
    await mount();
    await openPage("Profile");
    const name = page.getByLabelText("Specialist name");
    await name.fill("Writer two");
    await expect.poll(() => (store.data as DotsData).dots[0]?.name).toBe("Writer two");
    expect(store.changes).toBeGreaterThan(0);
    await page.getByLabelText("Specialist instructions").fill("Keep it short.");
    await expect.poll(() => (store.data as DotsData).dots[0]?.instructions).toBe("Keep it short.");
    await backToSettings();
    await openPage("Profile");
    await expect
      .element(page.getByLabelText("Specialist instructions"))
      .toHaveValue("Keep it short.");
  });

  it("R22 Delete asks first: no removes nothing, yes runs the guarded removal and closes", async () => {
    const props = await mount();
    const remove = page.getByRole("button", { name: "Delete bot" });
    await remove.click();
    await expect.poll(() => owners.confirm.mock.calls.length).toBe(1);
    expect(owners.confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({ destructive: true, title: "botsActions.deleteSpecialistTitle" }),
    );
    expect(owners.deleteSpecialist).not.toHaveBeenCalled();
    expect(props.close).not.toHaveBeenCalled();
    owners.confirm.mockImplementation(async () => true);
    await remove.click();
    await expect.poll(() => owners.deleteSpecialist.mock.calls.length).toBe(1);
    expect(owners.deleteSpecialist).toHaveBeenCalledWith(expect.objectContaining({ id: "writer" }));
    await expect.poll(() => props.close.mock.calls.length).toBe(1);
  });

  it("R22 says so and stays open when the guarded removal is refused", async () => {
    owners.confirm.mockImplementation(async () => true);
    owners.deleteSpecialist.mockImplementationOnce(async () => {
      throw new Error("DOTS_HOST_UNAVAILABLE");
    });
    const props = await mount();
    await page.getByRole("button", { name: "Delete bot" }).click();
    await expect.element(page.getByText("botsActions.deleteSpecialistFailed")).toBeVisible();
    expect(props.close).not.toHaveBeenCalled();
  });

  it("R14 lists the Bot's chats with archive, delete and show archived, through the panel's own ports", async () => {
    const current = sentChat();
    const older = sentChat({ draftId: "chat-2", title: "Old note", agentId: "agent-2" });
    owners.agents = [
      { id: "agent-1", serverId: "host", archivedAt: null },
      { id: "agent-2", serverId: "host", archivedAt: new Date("2026-11-01T00:00:00.000Z") },
    ];
    // Archiving marks the chat on the device and leaves it if it is shown.
    owners.archiveChat.mockImplementation(
      async (
        chat: DotChat,
        deps: { markArchived(id: string): void; close(dotId: string, id: string): void },
      ) => {
        deps.markArchived(chat.draftId);
        deps.close(chat.dotId, chat.draftId);
        return true;
      },
    );
    // Deleting removes the chat's links from the device and leaves it if it is shown.
    owners.deleteChat.mockImplementation(
      async (
        chat: DotChat,
        deps: { remove(id: string): void; close(dotId: string, id: string): void },
      ) => {
        deps.remove(chat.draftId);
        deps.close(chat.dotId, chat.draftId);
      },
    );
    const props = await mount({
      data: device({ chats: [current, older] }),
      group: "conversations",
      shownDraftId: "chat-1",
    });
    await expect.element(page.getByTestId("bot-settings-chats")).toBeVisible();
    // The archived chat is hidden until asked for.
    expect(testId("bot-chat-row-chat-2")).toBeNull();
    await page.getByTestId("bot-settings-toggle-archived").click();
    await expect.element(page.getByTestId("bot-chat-row-chat-2")).toBeVisible();
    await page.getByTestId("bot-chat-archive-chat-1").click();
    await expect.poll(() => owners.archiveChat.mock.calls.length).toBe(1);
    expect(owners.archiveChat.mock.calls[0]![0]).toMatchObject({ draftId: "chat-1" });
    await expect.poll(() => props.chatGone.mock.calls.length).toBe(1);
    expect(props.chatGone).toHaveBeenLastCalledWith("writer", "chat-1");
    await expect.poll(() => storedChat("chat-1")?.archivedAt).toBeTruthy();
    await page.getByTestId("bot-chat-delete-chat-2").click();
    await expect.poll(() => owners.deleteChat.mock.calls.length).toBe(1);
    expect(owners.deleteChat.mock.calls[0]![0]).toMatchObject({ draftId: "chat-2" });
    expect(owners.deleteChat.mock.calls[0]![1]).toMatchObject({ confirm: owners.confirm });
    await expect.poll(() => storedChat("chat-2")).toBeUndefined();
    expect(props.chatGone).toHaveBeenLastCalledWith("writer", "chat-2");
  });
});

describe("the look and pet chooser in the Bot panel", () => {
  const mascotOf = () => (store.data as DotsData).dots[0]?.mascot;
  for (const width of [1440, 390]) {
    it(`R25 ${width}px: the picker defaults to a ball, saves a preset at once, and Default returns to the seeded ball`, async () => {
      await mount({}, width);
      await openPage("Profile");
      await expect.element(page.getByTestId("bot-icon-picker")).toBeVisible();
      expect(mascotOf()).toBeUndefined();
      await page.getByTestId("bot-icon-picker-toggle").click();
      await expect.element(page.getByTestId("bot-look-ball-panel")).toBeVisible();
      expect(page.getByTestId("bot-look-ball-option").element().getAttribute("aria-checked")).toBe(
        "true",
      );
      const shotDir = import.meta.env.VITE_AMBLE_BOT_PICKER_SHOTS as string | undefined;
      if (shotDir) {
        await page.screenshot({ path: `${shotDir}/bot-picker-${width}.png` });
      }
      const preset = ORB_PALETTES[0]!;
      await page.getByTestId("bot-look-preset-0").click();
      await expect.poll(mascotOf).toBe(ballChoiceId(preset));
      await page.getByTestId("bot-look-default").click();
      await expect.poll(mascotOf).toBeUndefined();
    });
  }

  it("R25b shows the colour editor and saves a two-stop custom ball", async () => {
    await mount();
    await openPage("Profile");
    await page.getByTestId("bot-icon-picker-toggle").click();
    const dotId = (store.data as DotsData).dots[0]!.id;
    const seeded = ballSeedColors(dotId);
    await expect.element(page.getByTestId("bot-ball-colour-0-picker")).toBeVisible();
    await page.getByTestId("bot-look-swatch-1").click();
    await expect.element(page.getByTestId("bot-ball-colour-1-picker")).toBeVisible();
    await page.getByTestId("bot-look-colour-count").click();
    await expect.poll(mascotOf).toBe(ballChoiceId([seeded[0]!, seeded[1]!] as const));
  });

  it("R91 offers the pets gallery and the import from the same chooser, and a catalog pet is saved for this Bot", async () => {
    await mount();
    await openPage("Profile");
    await page.getByTestId("bot-icon-picker-toggle").click();
    await page.getByTestId("bot-look-pet-option").click();
    await expect.element(page.getByTestId("bot-pet-gallery")).toBeVisible();
    expect(document.querySelector('[data-testid="bot-pet-import-input"]')).not.toBeNull();
    const pet = OFFERED_PETS[0]!;
    await page.getByPlaceholder("Search pets").fill(pet.displayName);
    await page.getByTestId(`bot-pet-${pet.slug}`).click();
    await expect.poll(mascotOf).toBe(petChoiceId(pet.slug));
  });
});
