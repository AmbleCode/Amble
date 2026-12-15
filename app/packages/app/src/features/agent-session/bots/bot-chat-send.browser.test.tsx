/* eslint-disable react/jsx-max-depth -- The real screen needs its app providers. */
/**
 * The real new-chat screen sending a Bot draft: wherever it is sent from, the reviewed Bot request is
 * shown and goes with the create request, and a computer that cannot create it is sent nothing.
 */
import { composerHostEdges } from "./testing/real-composer-edges";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PortalProvider } from "@gorhom/portal";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { CommandCenterProvider } from "@/command-center/provider";
import {
  ComposerEditingScope,
  WorkspaceComposerEditingSessionsProvider,
} from "@/composer/editing-session";
import { ComposerPurposeProvider } from "@/composer/purpose";
import { ToastProvider } from "@/contexts/toast-context";
import { AddHostProvider } from "@/hosts/add-host";
import { CREATE_AGENT_PREFERENCES_STORAGE_KEY } from "@/create-agent-preferences/storage";
import { i18n } from "@/i18n/i18next";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { KeyboardShiftProvider } from "@/keyboard/shift";
import { NewWorkspaceScreen } from "@/screens/new-workspace-screen";
import { useDraftStore } from "@/stores/draft-store";
import { dotsRepository } from "./device-store";
import { makeBotsDraftPolicy, saveBotsDraftPolicy } from "./draft-policy";
import { emptyDotsData, type DotsData } from "./model";
import { botRunSchedules } from "./run-schedule";

// The screen is rendered without a navigator; it asks only whether it is focused.
vi.mock("expo-router/react-navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useIsFocused: () => true,
}));

const OUT = "../../../../../../../output/bots-settings-20261129";
// One reference for the whole file, as the host registry gives the screen.
const savedComputers = [
  {
    serverId: "computer",
    label: "Studio PC",
    appearance: {},
    lifecycle: {},
    connections: [],
    preferredConnectionId: null,
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
  },
];
let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  composerHostEdges.storage.clear();
  composerHostEdges.dispatch.mockClear();
  composerHostEdges.features.clear();
  composerHostEdges.launchModel = null;
  composerHostEdges.schedules.clear();
  composerHostEdges.hosts = savedComputers;
  // The model this person chose last, without which the screen sends nothing.
  composerHostEdges.storage.set(
    CREATE_AGENT_PREFERENCES_STORAGE_KEY,
    JSON.stringify({ provider: "codex", providerPreferences: { codex: { model: "gpt-6.1-sol" } } }),
  );
  useDraftStore.setState({ drafts: {}, createModalDraft: null });
  // This device has saved no Bots yet.
  await dotsRepository.reloadSaved();
  container = document.createElement("div");
  Object.assign(container.style, { height: "100vh", display: "flex", background: "#ffffff" });
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

/** What the Learning flow saves before it opens the ordinary new-chat screen. */
async function learningDraft(draftId: string) {
  await saveBotsDraftPolicy({
    version: 1,
    draftId,
    dotId: "researcher",
    dotName: "Researcher",
    spaces: [{ localId: "local", serverId: "computer", spaceId: "space", name: "Launch" }],
    defaultLocalSpaceId: "local",
    policy: { research: false, memory: false, learning: true, skillDelivery: false },
    managedConnections: false,
  });
}

async function show(
  draftId: string,
  presentation: "screen" | "library-chat",
  embedding: Pick<
    React.ComponentProps<typeof NewWorkspaceScreen>,
    "activePathname" | "beforeSubmit" | "isPresentationCurrent"
  > = {},
  hideModelControls = false,
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <PortalProvider>
          <CommandCenterProvider>
            <AddHostProvider>
              <KeyboardActionDispatcherProvider>
                <KeyboardShiftProvider>
                  <ToastProvider>
                    <ReducedMotionConfig mode={ReduceMotion.Always} />
                    <ComposerPurposeProvider
                      purpose="assistant"
                      hideModelControls={hideModelControls}
                    >
                      <WorkspaceComposerEditingSessionsProvider
                        workspaceKey={`bot:${draftId}`}
                        tabIds={[draftId]}
                      >
                        <ComposerEditingScope tabId={draftId} targetKey={draftId}>
                          <NewWorkspaceScreen
                            presentation={presentation}
                            serverId="computer"
                            draftId={draftId}
                            {...embedding}
                          />
                        </ComposerEditingScope>
                      </WorkspaceComposerEditingSessionsProvider>
                    </ComposerPurposeProvider>
                  </ToastProvider>
                </KeyboardShiftProvider>
              </KeyboardActionDispatcherProvider>
            </AddHostProvider>
          </CommandCenterProvider>
        </PortalProvider>
      </QueryClientProvider>,
    ),
  );
}

test.each([390, 1280])(
  "a Learning chat shows its Bot review on the ordinary new-chat screen at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    composerHostEdges.features.add("botChatCreation");
    await learningDraft("learning-draft");
    await botRunSchedules.choose("researcher", { type: "off" });
    await show("learning-draft", "screen");
    await expect.element(page.getByText(/Bots · Researcher/)).toBeVisible();
    await expect
      .element(page.getByTestId("bot-run-schedule-note"))
      .toHaveTextContent("Runs on its own: Off.");
    await page.screenshot({ path: `${OUT}/learning-review-${width}.png` });
  },
);

test("a Bot chat sends its approved request, with the schedule shown", async () => {
  await page.viewport(390, 900);
  composerHostEdges.features.add("botChatCreation");
  await learningDraft("bot-draft");
  await show("bot-draft", "library-chat");
  await expect
    .element(page.getByTestId("bot-run-schedule-note"))
    .toHaveTextContent(
      "Runs on its own: Every hour. Scheduled runs use your account's usage limits.",
    );
  await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Distill this");
  const send = page.getByRole("button", { name: "Send message", exact: true });
  await expect.element(send).toBeDisabled();
  await page.getByRole("switch", { name: "Allow these Bots tools for this chat" }).click();
  await expect.element(send).toBeEnabled();
  await page.screenshot({ path: `${OUT}/bot-chat-review-390.png` });
  await send.click();
  await vi.waitFor(() => expect(composerHostEdges.dispatch).toHaveBeenCalled());
  expect(composerHostEdges.dispatch.mock.calls[0]?.[0]).toMatchObject({
    agent: {
      bot: {
        draftId: "bot-draft",
        dotId: "researcher",
        spaceIds: ["space"],
        runSchedule: { type: "hourly" },
      },
    },
  });
});

test("a computer that only starts ordinary chats is sent nothing", async () => {
  await page.viewport(390, 900);
  // What v0.2.2 advertises.
  composerHostEdges.features.add("botCreation");
  await learningDraft("old-host-draft");
  await show("old-host-draft", "library-chat");
  await expect.element(page.getByText(/BOT_CREATION_UNAVAILABLE/)).toBeVisible();
  await expect.element(page.getByTestId("bot-run-schedule-note")).not.toBeInTheDocument();
  await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Distill this");
  await expect
    .element(page.getByRole("button", { name: "Send message", exact: true }))
    .toBeDisabled();
  expect(composerHostEdges.dispatch).not.toHaveBeenCalled();
});

test("a Bot set to Off on another device stays off, and is sent that way", async () => {
  await page.viewport(390, 900);
  composerHostEdges.features.add("botChatCreation");
  // Saved on the computer by another device; this device has never chosen anything.
  composerHostEdges.schedules.set("researcher", {
    runSchedule: { type: "off" },
    updatedAt: 1793000000000,
  });
  await learningDraft("second-device-draft");
  await show("second-device-draft", "library-chat");
  await expect
    .element(page.getByTestId("bot-run-schedule-note"))
    .toHaveTextContent("Runs on its own: Off.");
  await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Distill this");
  await page.getByRole("switch", { name: "Allow these Bots tools for this chat" }).click();
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await vi.waitFor(() => expect(composerHostEdges.dispatch).toHaveBeenCalled());
  expect(composerHostEdges.dispatch.mock.calls[0]?.[0]).toMatchObject({
    agent: { bot: { runSchedule: { type: "off" } } },
  });
});

test("a schedule the computer cannot read is asked about, never assumed hourly", async () => {
  await page.viewport(390, 900);
  composerHostEdges.features.add("botChatCreation");
  composerHostEdges.schedules.set("researcher", "unreadable");
  await learningDraft("unreadable-draft");
  await show("unreadable-draft", "library-chat");
  await expect.element(page.getByText(/BOT_RUN_SCHEDULE_UNAVAILABLE/)).toBeVisible();
  await expect.element(page.getByTestId("bot-run-schedule-note")).not.toBeInTheDocument();
  await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Distill this");
  await expect
    .element(page.getByRole("button", { name: "Send message", exact: true }))
    .toBeDisabled();
  await page.screenshot({ path: `${OUT}/bot-chat-schedule-unreadable-390.png` });
  expect(composerHostEdges.dispatch).not.toHaveBeenCalled();
});

const noCapabilities = { research: false, memory: false, connectedApps: false, learning: false };
/** Bots data as it arrives from the computer, where another device may have prepared its drafts. */
function syncedBots(capabilities: Partial<typeof noCapabilities>): DotsData {
  const policy = { ...noCapabilities, ...capabilities };
  return {
    ...emptyDotsData(),
    policy,
    spaces: [
      {
        id: "local",
        name: "Launch",
        description: "",
        hostBinding: { serverId: "computer", spaceId: "space" },
      },
    ],
    dots: [
      {
        id: "researcher",
        name: "Researcher",
        instructions: "Research.",
        spaceId: "local",
        composerDraftId: "composer-draft",
        policy,
      },
    ],
    chats: [
      {
        draftId: "synced-learning",
        dotId: "researcher",
        pageId: null,
        title: "Learning",
        createdAt: 1793000000000,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
    ],
  };
}
const saveBotsData = (data: DotsData) =>
  act(async () => {
    expect(dotsRepository.change(() => data)).toBe(true);
    await dotsRepository.flush();
  });

test.each([
  ["a Learning chat", "synced-learning", "screen"],
  ["the Bot's composer draft", "composer-draft", "library-chat"],
] as const)(
  "%s prepared on another device is held, never sent as an ordinary chat",
  async (_name, draftId, presentation) => {
    await page.viewport(390, 900);
    composerHostEdges.features.add("botChatCreation");
    await saveBotsData(syncedBots({ learning: true }));
    await show(draftId, presentation);
    await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Distill this");
    await expect.element(page.getByText(/BOT_CREATION_REQUEST_MISSING/)).toBeVisible();
    await page.screenshot({ path: `${OUT}/bot-chat-missing-request-${presentation}-390.png` });
    // The two screens label the same submit button differently.
    await expect.element(page.getByTestId("workspace-create-submit")).toBeDisabled();
    expect(composerHostEdges.dispatch).not.toHaveBeenCalled();
  },
);

test("a draft that belongs to no Bot is still sent as an ordinary chat", async () => {
  await page.viewport(390, 900);
  composerHostEdges.features.add("botChatCreation");
  await saveBotsData(syncedBots({ learning: true }));
  await show("ordinary-draft", "library-chat");
  await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await vi.waitFor(() => expect(composerHostEdges.dispatch).toHaveBeenCalled());
  expect(composerHostEdges.dispatch.mock.calls[0]?.[0]?.agent?.bot).toBeUndefined();
});

test("changing the Bot's settings unticks an unsent draft and sends the new settings", async () => {
  await page.viewport(390, 900);
  composerHostEdges.features.add("botChatCreation");
  const before = syncedBots({ learning: true, memory: true });
  await saveBotsData(before);
  await saveBotsDraftPolicy(makeBotsDraftPolicy(before, before.dots[0]!, "composer-draft")!);
  await show("composer-draft", "library-chat");
  await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Distill this");
  const allow = page.getByRole("switch", { name: "Allow these Bots tools for this chat" });
  const send = page.getByRole("button", { name: "Send message", exact: true });
  await allow.click();
  await expect.element(send).toBeEnabled();

  // Memory is turned off in the Bot's settings while the draft is still unsent.
  await saveBotsData(syncedBots({ learning: true }));
  await expect.element(allow).not.toBeChecked();
  await expect.element(send).toBeDisabled();
  expect(composerHostEdges.dispatch).not.toHaveBeenCalled();

  await allow.click();
  await send.click();
  await vi.waitFor(() => expect(composerHostEdges.dispatch).toHaveBeenCalled());
  expect(composerHostEdges.dispatch.mock.calls[0]?.[0]).toMatchObject({
    agent: { bot: { draftId: "composer-draft", policy: { learning: true, memory: false } } },
  });
});

test("a composer closed while its message is prepared creates nothing and says so", async () => {
  await page.viewport(390, 900);
  composerHostEdges.features.add("botChatCreation");
  let current = true;
  // Embedded as a Bot's composer is, on the Bots route.
  await show("closing-draft", "library-chat", {
    activePathname: "/dots",
    isPresentationCurrent: () => current,
    // The person leaves the composer while it is still preparing the message.
    beforeSubmit: async () => {
      current = false;
    },
  });
  await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect.element(page.getByText(/NEW_WORKSPACE_SUBMIT_INTERRUPTED/).first()).toBeVisible();
  expect(composerHostEdges.dispatch).not.toHaveBeenCalled();
});

test("a model chosen for a new chat applies to it without replacing the usual choice", async () => {
  await page.viewport(390, 900);
  composerHostEdges.launchModel = "gpt-6.1-mini";
  const usual = composerHostEdges.storage.get(CREATE_AGENT_PREFERENCES_STORAGE_KEY);
  await show("chosen-model-draft", "library-chat");
  await page.getByRole("textbox", { name: "Message agent...", exact: true }).fill("Hello");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await vi.waitFor(() => expect(composerHostEdges.dispatch).toHaveBeenCalled());
  expect(JSON.stringify(composerHostEdges.dispatch.mock.calls[0]?.[0])).toContain("gpt-6.1-mini");
  const after = composerHostEdges.storage.get(CREATE_AGENT_PREFERENCES_STORAGE_KEY);
  expect(JSON.parse(after ?? "{}").providerPreferences).toEqual(
    JSON.parse(usual ?? "{}").providerPreferences,
  );
});

test.each([
  [false, 1],
  [true, 0],
])("the composer's model controls follow hidden=%s", async (hideModelControls, count) => {
  await page.viewport(1280, 900);
  await show("controls-draft", "library-chat", {}, hideModelControls);
  const selectors = () => document.querySelectorAll('[data-testid="combined-model-selector"]');
  await expect
    .element(page.getByRole("textbox", { name: "Message agent...", exact: true }))
    .toBeVisible();
  await expect.poll(() => selectors().length).toBe(count);
});
