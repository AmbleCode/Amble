import { expect, test, vi } from "vitest";
import { authorizeManagedGoal } from "./admission.js";
import type { StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import type { RestartRecoveryAuthority } from "../../../server/agent/restart-recovery/index.js";

test.each(["write", "project", "archive", "placement", "principal", "model"])(
  "live managed goal admission rejects changed %s authority",
  async (change) => {
    const workspace = {
      workspaceId: "w",
      projectId: "p",
      cwd: process.cwd(),
      archivedAt: null as string | null,
    };
    const project = { projectId: "p", rootPath: process.cwd(), archivedAt: null as string | null };
    const principal = { permissions: ["workspace.write"], developer: { projectIds: ["p"] } };
    const record: StoredAgentRecord = {
      id: "a",
      provider: "claude",
      cwd: process.cwd(),
      workspaceId: "w",
      owner: { kind: "device", principalId: "d" },
      labels: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastStatus: "running",
    };
    const model = vi.fn(() => true);
    const authority = {
      workspaces: { get: async () => workspace },
      projects: { get: async () => project },
      principal: vi.fn(() => principal),
      allowsModel: model,
      isRemoteProvider: () => false,
    } as unknown as RestartRecoveryAuthority;
    const execution = {
      provider: "claude",
      owner: record.owner,
      workspaceId: "w",
      cwd: process.cwd(),
      config: { cwd: process.cwd() },
    };
    const guard = await authorizeManagedGoal(record, authority, () => execution);
    if (change === "write") principal.permissions = ["workspace.read"];
    if (change === "project") principal.developer.projectIds = [];
    if (change === "archive") project.archivedAt = new Date().toISOString();
    if (change === "placement") execution.workspaceId = "different";
    if (change === "principal")
      vi.mocked(authority.principal).mockImplementation(() => {
        throw new Error("DEVELOPER_ACCESS_DENIED");
      });
    if (change === "model") model.mockReturnValue(false);
    await expect(guard.assertAdmissionCurrent?.()).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
  },
);
