/* eslint-disable react-perf/jsx-no-new-function-as-prop -- Test-only route and settings seams. */
/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

// The combobox pulls @floating-ui/react-native, which requires the native react-native entry.
vi.mock("@/components/ui/combobox", () => ({ Combobox: () => null, ComboboxItem: () => null }));
import { DotsScreen } from "./screen";

const fixture = vi.hoisted(() => ({
  access: "allowed" as "loading" | "allowed" | "viewer" | "unavailable",
  layout: "current" as "current" | "next",
  loadNext: vi.fn(),
}));

vi.mock("./access", () => ({ useDotsAccess: () => fixture.access }));
// The layout choice and the new layout's chunk: the new layout loads only when asked for.
vi.mock("./next/switch", () => ({ useChosenBotsLayout: () => fixture.layout }));
vi.mock("./screen-loader", () => ({ loadNextBotsScreen: fixture.loadNext }));
vi.mock("@/components/deferred-content", () => ({
  DeferredContent: ({ load, testID }: { load: () => unknown; testID?: string }) => {
    load();
    return <div data-testid={testID} />;
  },
}));
vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
  router: { push: vi.fn() },
  useLocalSearchParams: () => ({}),
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("expo-crypto", () => ({ randomUUID: vi.fn(() => "fixture-id") }));
vi.mock("expo-router/react-navigation", () => ({ useIsFocused: () => true }));
vi.mock("@/hooks/use-app-visible", () => ({ useAppVisible: () => true }));
vi.mock("@/components/headers/menu-header", () => ({ MenuHeader: () => null }));
vi.mock("@/components/headers/screen-header", () => ({ ScreenHeader: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: () => null,
  SHEET_HORIZONTAL_PADDING_SCALE: 4,
  SheetHeaderView: () => null,
}));
vi.mock("@/components/retained-panel", () => ({
  RetainedPanelActivity: () => null,
  useRetainedPanelActive: () => true,
}));
vi.mock("./host-pages", () => ({ requestBotPages: vi.fn(), supportsBotPages: vi.fn() }));
vi.mock("./host-capabilities", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./host-capabilities")>()),
  requestBotsKnowledge: vi.fn(),
  supportsBotsKnowledge: vi.fn(),
  requestBotsConnections: vi.fn(),
  supportsBotsConnections: vi.fn(),
  requestBotsComputer: vi.fn(),
  supportsBotsComputer: vi.fn(),
  requestBotsResearch: vi.fn(),
  supportsBotsResearch: vi.fn(),
}));
vi.mock("./draft-policy", () => ({
  makeBotDraftPolicy: vi.fn(),
  saveBotDraftPolicy: vi.fn(),
}));
vi.mock("./creation-receipts", () => ({ prepareBotCreationDraft: vi.fn() }));
vi.mock("./knowledge", () => ({ BotsKnowledgePanel: () => null }));
vi.mock("./utility-pages/activity-page", () => ({ BotsActivityPage: () => null }));
vi.mock("./connections", () => ({ BotsConnectionsPanel: () => null }));
vi.mock("./computer", () => ({
  BotComputerSettingsHost: () => null,
  BotsComputerAutomationPanel: () => null,
}));
vi.mock("./runtime-settings", () => ({ BotsRuntimeSettings: () => null }));
vi.mock("./persona/index", () => ({ BotsDotPersona: () => null }));
vi.mock("./research-setup", () => ({ BotsResearchSetup: () => null }));
vi.mock("./learning-setup", () => ({ useBotLearningSetup: vi.fn() }));
vi.mock("./learning-draft", () => ({ prepareBotLearningDraft: vi.fn() }));
vi.mock("./restore", () => ({ BotsRestorePanel: () => null }));
vi.mock("./page-sync", () => ({ flushBotPageBeforeLeaving: vi.fn() }));
vi.mock("./knowledge-reviews", () => ({ useBotKnowledgeReviews: vi.fn() }));
vi.mock("./device-store", () => ({ dotsRepository: {} }));
vi.mock("./handoff", () => ({ prepareDotChat: vi.fn() }));
vi.mock("./conversation", () => ({
  continueBotPageConversation: vi.fn(),
  hasBotComposerTarget: vi.fn(),
  hasBotConversationReference: vi.fn(),
  openDotConversation: vi.fn(),
  openBotSourceConversation: vi.fn(),
  stageBotConversationContext: vi.fn(),
}));
vi.mock("./model", () => ({
  buildBotPageLink: vi.fn(),
  effectiveBotPolicy: vi.fn(),
  readBotLocation: vi.fn(),
  selectBotLocation: vi.fn(),
}));
vi.mock("./model-picker", () => ({ BotsModelPicker: () => null }));
vi.mock("./model-selection", () => ({
  selectBotModel: vi.fn(),
  botModelSelectionKey: vi.fn(),
}));
vi.mock("./actions", () => ({
  createPageActions: vi.fn(),
  setComputerBinding: vi.fn(),
}));
vi.mock("./export", () => ({ exportDotPage: vi.fn() }));
vi.mock("./workspace", () => ({ DotsWorkspace: () => null }));
vi.mock("./conversation-panel", () => ({ BotsConversationPanel: () => null }));
vi.mock("./start-composer", () => ({ BotsStartComposer: () => null }));

beforeEach(() => {
  fixture.access = "allowed";
  fixture.layout = "current";
  fixture.loadNext.mockClear();
});
afterEach(cleanup);

function redirectHref(view: ReturnType<typeof render>) {
  return view.queryByTestId("redirect")?.getAttribute("data-href") ?? null;
}

test("the Bots route still sends saved-app viewers to the restricted viewer", () => {
  fixture.access = "viewer";

  const view = render(<DotsScreen />);

  expect(redirectHref(view)).toBe("/viewer");
});

test("the Bots route keeps access loading feedback instead of redirecting", () => {
  fixture.access = "loading";

  const view = render(<DotsScreen />);

  expect(redirectHref(view)).toBeNull();
  expect(view.getByText("Loading…")).toBeTruthy();
});

test("a repeated check still sends saved-app viewers to the restricted viewer", () => {
  fixture.access = "viewer";

  const view = render(<DotsScreen />);

  expect(redirectHref(view)).toBe("/viewer");
});

test.each(["loading", "unavailable", "viewer"] as const)(
  "the new layout is not loaded while access is %s",
  (access) => {
    fixture.access = access;
    fixture.layout = "next";

    const view = render(<DotsScreen />);

    expect(view.queryByTestId("bots-next-screen")).toBeNull();
    expect(fixture.loadNext).not.toHaveBeenCalled();
  },
);

test("the new layout loads once access is allowed and this device previews it", () => {
  fixture.layout = "next";
  const view = render(<DotsScreen />);
  expect(view.getByTestId("bots-next-screen")).toBeTruthy();
  expect(fixture.loadNext).toHaveBeenCalled();
});
