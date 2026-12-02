import { beforeEach, expect, test, vi } from "vitest";
import { ManagerDeliverableSchema, ManagerPlacementSchema } from "@getpaseo/protocol/manager";
import { AgentSnapshotPayloadSchema } from "@getpaseo/protocol/messages";
import {
  managerTargetServerId,
  openManagerConversation,
  resolveManagerArtifact,
} from "./navigation";

const transport = vi.hoisted(() => ({
  sessions: {} as Record<string, { serverInfo: { serverId: string; permissions: string[] } }>,
  client: { fetchAgent: vi.fn(), fetchWorkspaces: vi.fn() },
  online: true,
  current: true,
  navigate: vi.fn(),
  remember: vi.fn(),
  accept: vi.fn(),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: transport.sessions }) },
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    acceptAgentSnapshot: transport.accept,
    getSnapshot: () => ({
      client: transport.current ? transport.client : null,
      connectionStatus: transport.online ? "online" : "offline",
    }),
  }),
}));
vi.mock("@/utils/navigate-to-agent", () => ({ navigateToAgent: transport.navigate }));
vi.mock("./return-navigation", () => ({ rememberManagerReturn: transport.remember }));

const placement = ManagerPlacementSchema.parse({
  hostId: "physical",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "reviewer",
  parentAgentId: "agent",
  availability: "available",
});
const deliverable = ManagerDeliverableSchema.parse({
  id: "output",
  name: "Result",
  mimeType: "text/plain",
  hostId: "physical",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "producer",
  path: "result.txt",
  fileReference: "opaque-reference",
  revision: "revision",
  digest: "a".repeat(64),
  sizeBytes: 20,
  availability: "available",
});
beforeEach(() => {
  transport.sessions = {
    alias: { serverInfo: { serverId: "physical", permissions: ["workspace.write"] } },
  };
  transport.online = true;
  transport.current = true;
  transport.navigate.mockReset();
  transport.remember.mockReset();
  transport.client.fetchAgent.mockReset().mockResolvedValue({
    agent: AgentSnapshotPayloadSchema.parse({
      id: "reviewer",
      workspaceId: "workspace",
      cwd: "C:/authorized/project",
      provider: "codex",
      model: null,
      createdAt: "2026-10-12T10:00:00Z",
      updatedAt: "2026-10-12T10:00:00Z",
      lastUserMessageAt: null,
      status: "idle",
      capabilities: {
        supportsStreaming: true,
        supportsSessionPersistence: true,
        supportsDynamicModes: false,
        supportsMcpServers: false,
        supportsReasoningStream: false,
        supportsToolInvocations: true,
      },
      currentModeId: null,
      availableModes: [],
      pendingPermissions: [],
      persistence: null,
      title: "Reviewer",
    }),
  });
  transport.accept.mockReset();
  transport.client.fetchWorkspaces.mockReset().mockResolvedValue({
    entries: [
      { id: "workspace", projectId: "project", workspaceDirectory: "C:/authorized/project" },
    ],
  });
});
test("physical identity maps to the currently authorized alias, never an assumed host route", async () => {
  expect(managerTargetServerId("physical")).toBe("alias");
  expect(await openManagerConversation(placement)).toBe(true);
  expect(transport.navigate).toHaveBeenCalledWith({
    serverId: "alias",
    workspaceId: "workspace",
    agentId: "reviewer",
  });
  expect(transport.accept).toHaveBeenCalledWith(
    "alias",
    expect.objectContaining({ id: "reviewer", serverId: "alias", workspaceId: "workspace" }),
  );
  expect(transport.client.fetchWorkspaces).toHaveBeenCalledWith({
    filter: { projectId: "project" },
    page: { limit: 200 },
  });
});
test("app-only and offline connections expose neither reviewer nor artifact", async () => {
  transport.sessions.alias.serverInfo.permissions = [];
  expect(await openManagerConversation(placement)).toBe(false);
  expect(await resolveManagerArtifact(deliverable)).toBeNull();
  expect(transport.client.fetchAgent).not.toHaveBeenCalled();
  transport.sessions.alias.serverInfo.permissions = ["workspace.write"];
  transport.online = false;
  expect(await openManagerConversation(placement)).toBe(false);
});
test("reviewer placement mismatch and a closed origin prevent navigation after awaits", async () => {
  transport.client.fetchAgent.mockResolvedValueOnce({ agent: { workspaceId: "other" } });
  expect(await openManagerConversation(placement)).toBe(false);
  let current = true;
  transport.client.fetchWorkspaces.mockImplementationOnce(async () => {
    current = false;
    return { entries: [{ id: "workspace", projectId: "project" }] };
  });
  expect(await openManagerConversation(placement, () => current)).toBe(false);
  expect(transport.navigate).not.toHaveBeenCalled();
});
test("artifact uses the exact authorized host workspace root and rejects metadata replacement", async () => {
  expect(await resolveManagerArtifact(deliverable)).toMatchObject({
    serverId: "alias",
    artifact: { cwd: "C:/authorized/project", path: "result.txt" },
  });
  transport.client.fetchWorkspaces.mockResolvedValueOnce({
    entries: [{ id: "workspace", projectId: "other", workspaceDirectory: "C:/other" }],
  });
  expect(await resolveManagerArtifact(deliverable)).toBeNull();
  transport.client.fetchWorkspaces.mockImplementationOnce(async () => {
    transport.current = false;
    return {
      entries: [
        { id: "workspace", projectId: "project", workspaceDirectory: "C:/authorized/project" },
      ],
    };
  });
  expect(await resolveManagerArtifact(deliverable)).toBeNull();
});
