import { afterEach, expect, test, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { VoiceRuntimeSnapshot } from "@/voice/voice-runtime";
import { useSessionStore, type Agent, type DaemonServerInfo } from "@/stores/session-store";
import { createBotsPersonaPorts } from "./persona-host";

const fixture = vi.hoisted(() => ({
  epoch: 1,
  online: true,
  supported: true,
  directoryReady: true,
  links: [
    {
      dotId: "dot",
      serverId: "host",
      agentId: "agent",
      workspaceId: "workspace",
      draftId: "draft",
    },
  ],
  client: { getLastServerInfoMessage: () => ({ features: { botRuntime: fixture.supported } }) },
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({
      connectionStatus: fixture.online ? "online" : "offline",
      connectionEpoch: fixture.epoch,
      clientGeneration: 1,
      agentDirectoryStatus: fixture.directoryReady ? "ready" : "revalidating",
    }),
    getClient: () => fixture.client,
    getHosts: () => [{ serverId: "host", label: "Computer" }],
    subscribeAll: () => () => {},
  }),
  isHostRuntimeConnected: (snapshot: { connectionStatus: string }) =>
    snapshot.connectionStatus === "online",
}));
vi.mock("../device-store", () => ({
  dotsRepository: {
    load: async () => {},
    getSnapshot: () => ({ ready: true, data: { dots: [{ id: "dot" }], chats: fixture.links } }),
    subscribe: () => () => {},
  },
}));
vi.mock("../host-capabilities", () => ({ requestBotRuntime: vi.fn() }));

afterEach(() => {
  useSessionStore.getState().clearSession("host");
  fixture.epoch = 1;
  fixture.directoryReady = true;
});

function seed() {
  const store = useSessionStore.getState();
  store.initializeSession("host", fixture.client as unknown as DaemonClient);
  const session = useSessionStore.getState().sessions.host;
  useSessionStore.setState({
    sessions: {
      ...useSessionStore.getState().sessions,
      host: {
        ...session,
        serverInfo: { permissions: ["daemon.manage"] } as DaemonServerInfo,
      },
    },
  });
  const agent: Agent = {
    serverId: "host",
    id: "agent",
    workspaceId: "workspace",
    provider: "codex",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(0),
    lastUserMessageAt: null,
    lastActivityAt: new Date(0),
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: false,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    title: "Researcher",
    cwd: "/repo",
    model: null,
    parentAgentId: null,
    labels: {},
  };
  useSessionStore.getState().setAgents("host", new Map([["agent", agent]]));
  return agent;
}

const target = [{ hostId: "host", agentIds: ["agent"] }];
test("the adapter follows real canonical turn state only for the exact saved chat", () => {
  const agent = seed();
  const ports = createBotsPersonaPorts(() => null);
  expect(ports.read("dot", target)[0].agents).toEqual(["idle"]);
  useSessionStore.getState().setAgents(
    "host",
    new Map([
      [
        "agent",
        {
          ...agent,
          turn: {
            phase: "open",
            turnId: "turn",
            startedAt: new Date(),
            cancellationRequestId: null,
          },
        },
      ],
    ]),
  );
  expect(ports.read("dot", target)[0].agents).toEqual(["working"]);
  expect(ports.read("other-dot", target)[0].authorized).toBe(false);
  expect(ports.read("dot", [{ hostId: "host", agentIds: ["unrelated"] }])[0].authorized).toBe(
    false,
  );
});

test("missing/revalidating metadata never becomes idle; revocation and reconnect change scope", () => {
  seed();
  const ports = createBotsPersonaPorts(() => null);
  const initial = ports.read("dot", target)[0];
  fixture.directoryReady = false;
  expect(ports.read("dot", target)[0].agents).toEqual(["unknown"]);
  fixture.epoch++;
  expect(ports.read("dot", target)[0].scope).not.toBe(initial.scope);
  const session = useSessionStore.getState().sessions.host;
  useSessionStore.setState({
    sessions: {
      ...useSessionStore.getState().sessions,
      host: { ...session, serverInfo: { ...session.serverInfo!, permissions: [] } },
    },
  });
  expect(ports.read("dot", target)[0].authorized).toBe(false);
});

test("a call on another agent or computer cannot animate this persona", () => {
  seed();
  let voice: VoiceRuntimeSnapshot = {
    phase: "listening",
    isVoiceMode: true,
    activeServerId: "other",
    activeAgentId: "agent",
    isVoiceSwitching: false,
    isMuted: false,
    isOutputMuted: false,
    callStartedAt: 1,
    userCaption: "",
    assistantCaption: "",
    botVoiceStatus: "none",
    liveProvider: null,
    livePhotoIgnored: false,
  };
  const ports = createBotsPersonaPorts(() => voice);
  expect(ports.read("dot", target)[0].callActive).toBe(false);
  voice = { ...voice, activeServerId: "host", activeAgentId: "other" };
  expect(ports.read("dot", target)[0].callActive).toBe(false);
  voice = { ...voice, activeAgentId: "agent" };
  expect(ports.read("dot", target)[0].callActive).toBe(true);
  voice = { ...voice, phase: "starting" };
  expect(ports.read("dot", target)[0].callLabel).toBe("Connecting call");
  voice = { ...voice, phase: "stopping" };
  expect(ports.read("dot", target)[0].callLabel).toBe("Ending call");
});
