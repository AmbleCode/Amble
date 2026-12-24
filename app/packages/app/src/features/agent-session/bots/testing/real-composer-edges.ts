/** Host/storage edges only: BotsStartComposer, NewWorkspaceScreen, Composer and editing sessions are real. */
import { vi } from "vitest";
import type { ReactNode } from "react";
const composerHostEdges = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  dispatch: vi.fn(),
  requests: vi.fn(),
  /** Host features a test turns on beside the chat workspaces the composer needs. */
  features: new Set<string>(),
  /** Saved computers. The real new-chat screen selects its route's computer only from these. */
  hosts: [] as unknown[],
  /** The model saved for a draft; null reads the fixture's usual choice. */
  launchModel: null as string | null,
  /** Bot run schedules as the computer keeps them; "unreadable" makes its reads fail. */
  schedules: new Map<string, unknown>(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => composerHostEdges.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      composerHostEdges.storage.set(key, value);
    },
    removeItem: async (key: string) => {
      composerHostEdges.storage.delete(key);
    },
  },
}));
vi.mock("@/runtime/host-runtime", async () => {
  const empty: never[] = [];
  const statuses = new Map();
  const mutations = {};
  const client = {
    isConnected: () => true,
    subscribe: () => () => {},
    subscribeConnectionStatus: () => () => {},
    subscribeRawMessages: () => () => {},
    on: () => () => {},
    request: async (...args: unknown[]) => {
      composerHostEdges.requests(...args);
      return {};
    },
    sendAgentMessage: composerHostEdges.dispatch,
    createWorkspace: composerHostEdges.dispatch,
    bots: async (request: { action: string; botId: string; saved?: unknown }) => {
      if (composerHostEdges.schedules.get(request.botId) === "unreadable")
        throw new Error("BOTS_UNAVAILABLE");
      if (request.action === "set_run_schedule")
        composerHostEdges.schedules.set(request.botId, request.saved);
      return {
        type: "run_schedule",
        botId: request.botId,
        saved: composerHostEdges.schedules.get(request.botId) ?? null,
      };
    },
  };
  const store = {
    getClient: () => client,
    getHosts: () => composerHostEdges.hosts,
    acceptWorkspaceSnapshots: () => {},
    // Bot persona status reads and follows every host runtime; like useHostRuntimeSnapshot here,
    // the snapshot is absent and these fixed hosts never change.
    getSnapshot: () => null,
    subscribeAll: () => () => {},
  };
  return {
    ...(await import("../../../../../test-stubs/host-runtime")),
    getHostRuntimeStore: () => store,
    hasConfiguredLocalDaemonOverride: () => false,
    isHostRuntimeConnected: () => true,
    isHostRuntimeDirectoryLoading: () => false,
    useHostRuntimeConnectionWarnings: () => empty,
    useHostRuntimeIsInitialConnectionPending: () => false,
    useHostRuntimeClient: () => client,
    useHostRuntimeIsConnected: () => true,
    useHostRuntimeSnapshot: () => null,
    useHosts: () => composerHostEdges.hosts,
    useHostRegistryLoaded: () => true,
    useHostRuntimeAgentDirectoryStatus: () => "ready",
    useHostRuntimeConnectionStatus: () => "connected",
    useHostRuntimeIsDirectoryLoading: () => false,
    useHostRegistryStatus: () => "loaded",
    useHostRuntimeConnectionStatuses: () => statuses,
    useHostRuntimeLastError: () => null,
    useHostMutations: () => mutations,
  };
});
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHostFeature: (_host: string, key: string) =>
    key === "ambleChatWorkspaces" || composerHostEdges.features.has(key),
  useHostFeatureMap: () => new Map(),
}));
vi.mock("@/screens/new-workspace/initial-context", () => {
  // The real picker reconciles when the host list changes. Empty results must
  // keep the same reference until the fake host data actually changes.
  const allHosts: never[] = [];
  const projects: never[] = [];
  const noop = () => {};
  return {
    useNewWorkspaceInitialContext: ({ serverId }: { serverId: string }) => ({
      allHosts,
      projects,
      selectedServerId: serverId,
      routeProject: null,
      routeProjectContextViewKey: null,
      lastActiveProject: null,
      hostPickerOpen: false,
      handleSelectHost: noop,
      handleHostPickerOpenChange: noop,
      openHostPicker: noop,
    }),
  };
});
vi.mock("@/hooks/use-providers-snapshot", () => {
  const snapshot = {
    entries: [
      {
        provider: "codex",
        enabled: true,
        status: "ready",
        notInstalled: false,
        models: [
          { id: "gpt-6.1-sol", label: "GPT-6.1 Sol", provider: "codex" },
          { id: "gpt-6.1-mini", label: "GPT-6.1 Mini", provider: "codex" },
        ],
      },
    ],
    isLoading: false,
  };
  return {
    useProvidersSnapshot: () => snapshot,
    fetchProvidersSnapshot: async () => snapshot,
    prefetchProvidersSnapshot: async () => {},
    refreshAndApplyProvidersSnapshot: async () => snapshot,
  };
});
vi.mock("@/agent-profiles", () => {
  const intent = { ready: true, error: null, setup: { provider: "codex", model: "gpt-6.1-sol" } };
  let chosen: typeof intent | undefined;
  return {
    useAgentProfiles: () => ({ profiles: [], isLoading: false, error: null }),
    saveAgentProfileDraftIntent: async () => {},
    saveAgentModelDraftIntent: async () => {},
    clearAgentProfileDraftIntent: async () => {},
    AgentProfilesSection: () => {
      throw new Error("Profile settings are outside this host-edge fixture");
    },
    useAgentProfileDraftIntent: () => {
      const model = composerHostEdges.launchModel;
      if (!model) return intent;
      chosen ??= { ready: true, error: null, setup: { provider: "codex", model } };
      return chosen;
    },
    useAgentProfilePicker: () => null,
    useAgentProfileEditor: () => ({ element: null }),
    useAgentProfileApply: () => null,
    AgentProfileGlyph: () => null,
  };
});
vi.mock("@/contexts/voice-context", () => ({
  VoiceProvider: ({ children }: { children: ReactNode }) => children,
  useVoiceOptional: () => null,
  useVoice: () => null,
  useVoiceTelemetry: () => null,
  useVoiceTelemetryOptional: () => null,
  useVoiceRuntimeOptional: () => null,
  useVoiceAudioEngineOptional: () => null,
}));
vi.mock("@/hooks/use-dictation", () => ({
  awaitsDictationDecision: (status: { kind: string }) =>
    status.kind === "failed" || status.kind === "empty",
  useDictation: () => ({
    isRecording: false,
    isRecordingActive: () => false,
    isProcessing: false,
    partialTranscript: "",
    volume: 0,
    duration: 0,
    error: null,
    status: "idle",
    startDictation: async () => {},
    cancelDictation: async () => {},
    confirmDictation: async () => {},
    retryFailedDictation: async () => {},
    discardFailedDictation: () => {},
    reset: () => {},
  }),
}));
vi.mock("expo-router", async () => ({
  useFocusEffect: (await import("react")).useEffect,
  router: { push: () => {}, replace: () => {}, back: () => {} },
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/dots",
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  useNavigation: () => ({}),
  useRootNavigationState: () => null,
  useSegments: () => [],
  Link: () => null,
  Redirect: () => null,
}));
vi.mock("@/hooks/use-image-attachment-picker", () => ({
  CameraAccessDeniedError: class CameraAccessDeniedError extends Error {},
  useImageAttachmentPicker: () => ({ pickImages: async () => [], pickMedia: async () => null }),
}));
vi.mock("@/hooks/use-file-picker", () => ({
  useFilePicker: () => ({ pickFiles: async () => [] }),
}));

export { composerHostEdges };

vi.mock("expo-sharing", () => ({
  isAvailableAsync: async () => false,
  shareAsync: async () => {},
}));
vi.mock("expo-haptics", () => ({
  selectionAsync: async () => {},
  impactAsync: async () => {},
  notificationAsync: async () => {},
  performAndroidHapticsAsync: async () => {},
  ImpactFeedbackStyle: {
    Light: "light",
    Medium: "medium",
    Heavy: "heavy",
    Soft: "soft",
    Rigid: "rigid",
  },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
  AndroidHaptics: {},
}));

vi.mock("expo/fetch", () => ({
  fetch: async () => {
    throw new Error("Native network is unavailable in the composer fixture");
  },
}));
