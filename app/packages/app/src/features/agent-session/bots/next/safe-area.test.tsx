/**
 * @vitest-environment jsdom
 */
// The new Bots layout draws its own headers, so the screen itself must keep them below the status
// bar. This renders the screen the Bots route shows, with its places stubbed out.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextBotsScreen } from "./entry";

const fixtures = vi.hoisted(() => ({
  snapshot: { ready: true, data: { dots: [], chats: [] } },
  hosts: [],
  statuses: new Map(),
  params: {},
  nothing: () => null,
}));

vi.mock("./frame", () => ({ BotsFrame: () => <div data-testid="frame" /> }));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), setParams: vi.fn() },
  useLocalSearchParams: () => fixtures.params,
}));
vi.mock("expo-router/react-navigation", () => ({ useIsFocused: () => true }));
vi.mock("../kit/strings", () => ({ useBotsStrings: () => ({ t: (text: string) => text }) }));
vi.mock("@/contexts/toast-api-context", () => ({ useOptionalToast: () => null }));
vi.mock("@/data/query-client", () => ({ queryClient: { setQueryDefaults: vi.fn() } }));
vi.mock("@/hooks/use-app-visible", () => ({ useAppVisible: () => true }));
vi.mock("@/hosts/host-display-name", () => ({ hostDisplayName: () => "" }));
vi.mock("@/runtime/host-features", () => ({ useHostFeatureMap: () => fixtures.statuses }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeConnectionStatuses: () => fixtures.statuses,
  useHosts: () => fixtures.hosts,
}));
vi.mock("@/stores/session-store", () => ({ useSessionStore: () => false }));
vi.mock("../computer", () => ({ resolveBotsSurfaceServerId: () => null }));
vi.mock("../computer/use-auto-bind", () => ({ useBotComputerAutoBind: () => undefined }));
vi.mock("../device-store", () => ({
  dotsRepository: {
    subscribe: () => () => {},
    getSnapshot: () => fixtures.snapshot,
    load: async () => {},
  },
}));
vi.mock("../extensions/index", () => ({
  ChordsExtensionEnvironment: ({ children }: { children: React.ReactNode }) => children,
  ChordsTheme: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../kit/compat/expo-router", () => ({
  readSharedLocation: () => null,
  sharedNavigation: { reset: vi.fn() },
}));
vi.mock("../kit/compat/uniwind", () => ({
  SharedScreenTheme: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./host-sync-mount", () => ({
  NextBotsHostSync: fixtures.nothing,
  nextBotsHostNotice: null,
}));
vi.mock("../pets", () => ({
  LookPreferenceProvider: ({ children }: { children: React.ReactNode }) => children,
  PetLibraryHosts: fixtures.nothing,
  useHostLookPreference: () => null,
}));
vi.mock("../pets/look-store", () => ({
  HostBotLookProvider: ({ children }: { children: React.ReactNode }) => children,
  useBotLookStore: () => null,
}));
vi.mock("../notification-avatar-copies", () => ({ NotificationAvatarCopies: fixtures.nothing }));
vi.mock("../save-recovery", () => ({
  BotsSaveRecovery: fixtures.nothing,
  useBotsSaveRecovery: () => ({}),
}));
vi.mock("../seams/auth", () => ({ reportSessionChanged: vi.fn() }));
vi.mock("../seams/host", () => ({ bindSeamHost: vi.fn() }));
vi.mock("../seams/live", () => ({ KINDS: {}, liveOptions: () => ({}), readKindsAgain: vi.fn() }));
vi.mock("./bot-removal", () => ({ confirmRoutineRun: vi.fn(), frameBotRemoval: vi.fn() }));
vi.mock("./new-bot", () => ({ createNamedBot: vi.fn() }));
vi.mock("./new-group", () => ({ startGroup: vi.fn() }));
vi.mock("./host-binding", () => ({
  chooseFrameHost: () => null,
  deviceBotOrder: vi.fn(),
  deviceRooms: vi.fn(),
  seamAgentsOf: vi.fn(),
  seamQuestionsOf: vi.fn(),
  seamRequestsOf: vi.fn(),
}));
vi.mock("./switch", () => ({ leavePreviewForSession: vi.fn() }));
vi.mock("./device-words", () => ({ keepDeviceWords: vi.fn() }));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const cleanups: Array<() => void> = [];
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

/** The room left above the layout: the top padding of everything it is drawn inside. */
function spaceAbove(insets: { top: number; right: number; bottom: number; left: number }) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  cleanups.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  act(() =>
    root.render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <NextBotsScreen />
      </SafeAreaInsetsContext.Provider>,
    ),
  );
  let node = container.querySelector('[data-testid="frame"]')?.parentElement ?? null;
  expect(node).not.toBeNull();
  let total = 0;
  while (node && node !== container) {
    total += Number.parseFloat(window.getComputedStyle(node).paddingTop) || 0;
    node = node.parentElement;
  }
  return total;
}

describe("the new Bots layout's top inset", () => {
  it("starts below a phone's status bar, once", () => {
    expect(spaceAbove({ top: 47, right: 0, bottom: 34, left: 0 })).toBe(47);
  });

  it("adds no space where the window has no inset", () => {
    expect(spaceAbove({ top: 0, right: 0, bottom: 0, left: 0 })).toBe(0);
  });
});
