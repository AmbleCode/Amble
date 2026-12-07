// The Bot panel in the new layout: the eight things a Bot has, in order and only where there is
// something to set, over Amble's long Bot settings form, which stays the editor. These cases prove
// the form autosaves through the device Bots store, Delete keeps its question and its guarded
// removal, Done closes, and the panel's parts open the form's own sections or the current layout.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { emptyDotsData, type Dot, type DotChat, type DotsData } from "../model";
import { MASCOT_CHOICES } from "../mascot-characters";
import { OFFERED_PETS, petChoiceId } from "../pets/petdex";
import { BotPanel } from "./bot-panel";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const store = vi.hoisted(() => ({ data: null as unknown, snapshot: null as unknown, changes: 0 }));
const owners = vi.hoisted(() => ({
  confirm: vi.fn(async () => false),
  deleteSpecialist: vi.fn(async () => undefined),
  setSpaceAccess: vi.fn(async () => undefined),
  /** The chat archive and delete the panel's ports hand to their own owners. */
  archiveChat: vi.fn(),
  deleteChat: vi.fn(),
  /** What the computer says about its agents (their archive state), as the chats list reads it. */
  agents: [] as unknown[],
}));

// A phone shows the chooser as a sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  // Every name the settings tree imports must exist, drawn or not.
  const names = [
    ..."Svg SvgXml Path Circle G Line Rect Polyline Polygon Ellipse".split(" "),
    ..."Defs LinearGradient Stop ClipPath".split(" "),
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
vi.mock("../model-picker", () => ({
  BotsModelPicker: () => React.createElement("div", { "data-testid": "fake-model-picker" }),
}));
// The Bot's computer settings have their own suites; here, which Bot and chat they are given.
vi.mock("../computer/settings-host", () => ({
  BotComputerSettingsHost: (props: { dot: Dot; chat: DotChat | null }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-computer-settings" },
      `${props.dot.id}:${props.chat?.draftId ?? "none"}`,
    ),
}));
// Checkpoints and import have their own suites; here, that the Bot panel mounts them for this Bot
// and its computer, and nothing else of the upkeep panels.
vi.mock("../hermes", () => ({
  BotsCheckpointsSection: (props: {
    serverId: string;
    bots: { agentId: string; name: string }[];
  }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-checkpoints" },
      `${props.serverId}:${props.bots.map((bot) => `${bot.agentId}=${bot.name}`).join(",")}`,
    ),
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
// The guarded removal and Space grants are the current layout's own page actions.
vi.mock("./bot-removal", () => ({
  framePageActions: () => ({
    deleteSpecialist: owners.deleteSpecialist,
    setSpaceAccess: owners.setSpaceAccess,
  }),
}));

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
  const root = createRoot(container);
  const props = {
    reveal: vi.fn(),
    close: vi.fn(),
    openChat: vi.fn(),
    chatGone: vi.fn(),
    openInCurrent: vi.fn(),
    showRoutines: vi.fn(),
    showUpkeep: vi.fn(),
    notify: vi.fn(),
  };
  await act(async () =>
    root.render(
      <>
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
      </>,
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

function things(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-testid^="bots-next-bot-thing-"]')].map(
    (row) => row.dataset.testid!.replace("bots-next-bot-thing-", ""),
  );
}

describe("the Bot panel in the new layout", () => {
  for (const mode of ["light", "dark"] as const) {
    for (const width of [1440, 390]) {
      it(`${mode} ${width}px: the eight things in order over the long settings form`, async () => {
        await mount(
          {
            data: device({
              dots: [
                {
                  ...writer,
                  policy: { research: false, memory: true, connectedApps: false, learning: false },
                },
              ],
              chats: [sentChat()],
            }),
          },
          width,
          mode,
        );
        await expect.element(page.getByTestId("bots-next-bot-things")).toBeVisible();
        expect(things()).toEqual([
          "conversations",
          "routines",
          "memory",
          "apps",
          "computer",
          "approvals",
          "activity",
        ]);
        await expect
          .element(page.getByTestId("bots-next-bot-thing-conversations"))
          .toHaveTextContent("1 chat");
        await expect
          .element(page.getByTestId("bots-next-bot-thing-computer"))
          .toHaveTextContent("Studio Mac");
        // The long form is the editor: Bot settings with its name, Done and Delete.
        const form = testId("song-bot-settings-pane")!;
        expect(form).not.toBeNull();
        expect(form.contains(testId("bots-next-bot-things"))).toBe(true);
        await expect.element(page.getByLabelText("Specialist name")).toHaveValue("Writer");
        await expect.element(page.getByRole("button", { name: "Done" })).toBeVisible();
        // The chats list is the form's own, read from the Bot's chat on its computer.
        await expect.element(page.getByTestId("song-settings-chats")).toBeInTheDocument();
      });
    }
  }

  it("lists only what can be set for a Bot with nothing sent yet", async () => {
    await mount();
    await expect.element(page.getByTestId("bots-next-bot-things")).toBeVisible();
    expect(things()).toEqual(["apps", "computer", "approvals"]);
    await expect
      .element(page.getByTestId("bots-next-bot-thing-computer"))
      .toHaveTextContent("No computer selected");
    expect(testId("song-settings-chats")).toBeNull();
  });

  it("each part opens its section of the form, or the current layout where it lives for now", async () => {
    const props = await mount({
      data: device({
        dots: [
          {
            ...writer,
            policy: { research: false, memory: true, connectedApps: false, learning: false },
          },
        ],
        chats: [sentChat()],
      }),
    });
    await page.getByTestId("bots-next-bot-thing-computer").click();
    expect(props.reveal).toHaveBeenLastCalledWith("computer");
    await page.getByTestId("bots-next-bot-thing-approvals").click();
    expect(props.reveal).toHaveBeenLastCalledWith("computer");
    // Apps is its own place: what the Bot can use, beside its chat.
    await page.getByTestId("bots-next-bot-thing-apps").click();
    expect(props.showUpkeep).toHaveBeenLastCalledWith("plugins", "writer");
    expect(props.reveal).toHaveBeenLastCalledWith("computer");
    await page.getByTestId("bots-next-bot-thing-conversations").click();
    expect(props.reveal).toHaveBeenLastCalledWith("conversations");
    expect(props.openInCurrent).not.toHaveBeenCalled();
    // Routines is its own place, not a part of the form and not the current layout.
    await page.getByTestId("bots-next-bot-thing-routines").click();
    expect(props.showRoutines).toHaveBeenLastCalledWith("writer");
    expect(props.reveal).toHaveBeenLastCalledWith("conversations");
    expect(props.reveal).toHaveBeenCalledTimes(3);
    expect(props.openInCurrent).not.toHaveBeenCalled();
    // Memory is its own place too.
    await page.getByTestId("bots-next-bot-thing-memory").click();
    expect(props.showUpkeep).toHaveBeenLastCalledWith("memory", "writer");
    expect(props.openInCurrent).not.toHaveBeenCalled();
    await page.getByTestId("bots-next-bot-thing-activity").click();
    expect(props.showUpkeep).toHaveBeenLastCalledWith("bot-activity", "writer");
    expect(props.openInCurrent).not.toHaveBeenCalled();
  });

  it("ends with checkpoints for this Bot's chat and the import preview, on its computer", async () => {
    await mount({
      data: device({
        chats: [
          sentChat(),
          sentChat({ draftId: "chat-2", createdAt: 2, agentId: "agent-2" }),
          sentChat({ draftId: "other", dotId: "scout", agentId: "agent-scout" }),
        ],
      }),
    });
    const form = testId("song-bot-settings-pane")!;
    // Only this Bot's newest chat is offered to checkpoint, never another Bot's.
    await expect
      .element(page.getByTestId("fake-checkpoints"))
      .toHaveTextContent("host:agent-2=Writer");
    await expect.element(page.getByTestId("fake-import")).toHaveTextContent("host");
    expect(form.contains(testId("fake-checkpoints"))).toBe(true);
    // After the form's own sections, not above them.
    const order = [...form.querySelectorAll("[data-testid]")].map((node) =>
      node.getAttribute("data-testid"),
    );
    expect(order.indexOf("fake-checkpoints")).toBeGreaterThan(order.indexOf("song-settings-chats"));
    expect(order.indexOf("fake-import")).toBeGreaterThan(order.indexOf("fake-checkpoints"));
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

  it("R21 autosaves each edit to the device's Bots, and Done closes", async () => {
    const props = await mount();
    const name = page.getByLabelText("Specialist name");
    await name.fill("Writer two");
    await expect.poll(() => (store.data as DotsData).dots[0]?.name).toBe("Writer two");
    expect(store.changes).toBeGreaterThan(0);
    await page.getByLabelText("Specialist instructions").fill("Keep it short.");
    await expect.poll(() => (store.data as DotsData).dots[0]?.instructions).toBe("Keep it short.");
    await page.getByRole("button", { name: "Done" }).click();
    expect(props.close).toHaveBeenCalledTimes(1);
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
    await expect.element(page.getByTestId("song-settings-chats")).toBeVisible();
    // The archived chat is hidden until asked for.
    expect(testId("bot-chat-row-chat-2")).toBeNull();
    await page.getByTestId("song-settings-toggle-archived").click();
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
    it(`R25 ${width}px: a character is chosen from the palette, saved at once, and Automatic returns to the automatic pick`, async () => {
      await mount({}, width);
      await expect.element(page.getByTestId("song-icon-picker")).toBeVisible();
      expect(mascotOf()).toBeUndefined();
      await page.getByTestId("song-icon-picker-toggle").click();
      const first = MASCOT_CHOICES[0]!;
      await page.getByTestId(`song-icon-${first.id}`).click();
      await expect.poll(mascotOf).toBe(first.id);
      await page.getByTestId("song-icon-picker-toggle").click();
      await page.getByTestId("song-icon-automatic").click();
      await expect.poll(mascotOf).toBeUndefined();
    });
  }

  it("R91 offers the pets gallery and the import from the same chooser, and a catalog pet is saved for this Bot", async () => {
    await mount();
    await page.getByTestId("song-icon-picker-toggle").click();
    await expect.element(page.getByTestId("song-pet-gallery")).toBeVisible();
    expect(document.querySelector('[data-testid="song-pet-import-input"]')).not.toBeNull();
    const pet = OFFERED_PETS[0]!;
    await page.getByPlaceholder("Search pets").fill(pet.displayName);
    await page.getByTestId(`song-pet-${pet.slug}`).click();
    await expect.poll(mascotOf).toBe(petChoiceId(pet.slug));
  });
});
