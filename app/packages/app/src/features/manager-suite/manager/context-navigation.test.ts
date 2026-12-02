import { beforeEach, expect, test, vi } from "vitest";
import { ManagerProjectContextSchema, ManagerSnapshotSchema } from "@getpaseo/protocol/manager";
import { managerFixture } from "./fixtures.test-support";
import type { ManagerClientPort } from "./state";
import {
  cancelManagerContextRequest,
  consumeManagerContextRequest,
  managerContextRequestCurrent,
  requestManagerContext,
} from "./context-navigation";

const fixture = vi.hoisted(() => ({
  sessions: {} as Record<
    string,
    {
      serverInfo: {
        serverId: string;
        permissions: string[];
        features: { manager: { version: number } };
      };
    }
  >,
  runtimes: {} as Record<
    string,
    {
      client: ManagerClientPort | null;
      connectionStatus: string;
      clientGeneration: number;
      connectionEpoch: number;
    }
  >,
  navigate: vi.fn(),
  remember: vi.fn(),
  sequence: 0,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: fixture.sessions }) },
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getSnapshot: (id: string) => fixture.runtimes[id] }),
}));
vi.mock("@/stores/draft-keys", () => ({ generateDraftId: () => `context-${++fixture.sequence}` }));
vi.mock("./return-navigation", () => ({ rememberManagerReturn: fixture.remember }));
vi.mock("@/utils/navigate-to-agent", () => ({ navigateToAgent: vi.fn() }));

const permissions = ["daemon.manage", "workspace.read", "workspace.write"];
const context = ManagerProjectContextSchema.parse({
  hostId: "target-physical",
  projectId: "target-project",
  workspaceId: "target-workspace",
  name: "Remote project",
  revision: 2,
  description: "Cached source description",
  sources: [],
});
function snapshots() {
  const base = managerFixture();
  const source = ManagerSnapshotSchema.parse({
    ...base,
    manager: {
      ...base.manager,
      id: "source-manager",
      hostId: "source-physical",
      scope: { kind: "host" },
    },
  });
  const target = ManagerSnapshotSchema.parse({
    ...base,
    manager: {
      ...base.manager,
      id: "target-manager",
      hostId: "target-physical",
      agentId: "target-manager-agent",
      scope: { kind: "host" },
    },
    projects: [{ ...context, revision: 17, description: "Fresh actual target description" }],
  });
  return {
    source,
    target,
    origin: { serverId: "source-alias", manager: source.manager, taskId: "source-task" },
  };
}
function requestedId(): string {
  return new URL(fixture.navigate.mock.calls.at(-1)![0], "https://ui.invalid").searchParams.get(
    "managerContext",
  )!;
}
beforeEach(() => {
  cancelManagerContextRequest();
  fixture.navigate.mockReset();
  fixture.remember.mockReset();
  fixture.sequence = 0;
  fixture.sessions = {
    "source-alias": {
      serverInfo: {
        serverId: "source-physical",
        permissions,
        features: { manager: { version: 1 } },
      },
    },
    "target-alias": {
      serverInfo: {
        serverId: "target-physical",
        permissions,
        features: { manager: { version: 1 } },
      },
    },
  };
  fixture.runtimes = Object.fromEntries(
    ["source-alias", "target-alias"].map((id) => [
      id,
      {
        client: { manager: vi.fn<ManagerClientPort["manager"]>() },
        connectionStatus: "online",
        clientGeneration: 1,
        connectionEpoch: 1,
      },
    ]),
  );
});

test("foreign configuration uses the authenticated target alias and fresh target scope, without a source mutation", () => {
  const { target, origin } = snapshots();
  expect(requestManagerContext(context, origin, fixture.navigate)).toBe(true);
  expect(fixture.navigate).toHaveBeenCalledWith(
    expect.stringMatching(/^\/h\/target-alias\/manager-context\?managerContext=/),
  );
  const request = consumeManagerContextRequest(requestedId(), "target-alias", target)!;
  expect(request.client).toBe(fixture.runtimes["target-alias"]!.client);
  expect(request).not.toHaveProperty("description");
  expect(request).not.toHaveProperty("sources");
  expect(request).not.toHaveProperty("revision");
  expect(fixture.remember).toHaveBeenCalledWith("target-alias", "target-manager-agent", origin);
  expect(fixture.runtimes["source-alias"]!.client!.manager).not.toHaveBeenCalled();
  expect(fixture.runtimes["target-alias"]!.client!.manager).not.toHaveBeenCalled();
});

test("Developer target, offline target and unknown physical host have no Owner route or RPC", () => {
  const { origin } = snapshots();
  fixture.sessions["target-alias"]!.serverInfo.permissions = ["workspace.read", "workspace.write"];
  expect(requestManagerContext(context, origin, fixture.navigate)).toBe(false);
  fixture.sessions["target-alias"]!.serverInfo.permissions = permissions;
  fixture.runtimes["target-alias"]!.connectionStatus = "offline";
  expect(requestManagerContext(context, origin, fixture.navigate)).toBe(false);
  fixture.runtimes["target-alias"]!.connectionStatus = "online";
  expect(requestManagerContext({ ...context, hostId: "unmapped" }, origin, fixture.navigate)).toBe(
    false,
  );
  expect(fixture.navigate).not.toHaveBeenCalled();
  expect(fixture.remember).not.toHaveBeenCalled();
  expect(fixture.runtimes["target-alias"]!.client!.manager).not.toHaveBeenCalled();
});

test("connection replacement fences late target activation and a closed intent cannot reopen", () => {
  const { origin, target } = snapshots();
  requestManagerContext(context, origin, fixture.navigate);
  const id = requestedId();
  fixture.runtimes["target-alias"]!.connectionEpoch++;
  expect(consumeManagerContextRequest(id, "target-alias", target)).toBeNull();
  expect(fixture.remember).not.toHaveBeenCalled();
  fixture.runtimes["target-alias"]!.connectionEpoch--;
  const request = consumeManagerContextRequest(id, "target-alias", target)!;
  cancelManagerContextRequest(id);
  expect(managerContextRequestCurrent(request, "target-alias")).toBe(false);
});

test("fresh target project placement is required and a source snapshot cannot seed target editing", () => {
  const { origin, source, target } = snapshots();
  requestManagerContext(context, origin, fixture.navigate);
  const id = requestedId();
  expect(consumeManagerContextRequest(id, "target-alias", source)).toBeNull();
  expect(consumeManagerContextRequest(id, "target-alias", { ...target, projects: [] })).toBeNull();
  expect(consumeManagerContextRequest(id, "source-alias", target)).toBeNull();
  expect(fixture.remember).not.toHaveBeenCalled();
});

test("a newer explicit selection cancels the older request without clearing the new one", () => {
  const { origin, target } = snapshots();
  requestManagerContext(context, origin, fixture.navigate);
  const first = requestedId();
  requestManagerContext(context, origin, fixture.navigate);
  const second = requestedId();
  expect(consumeManagerContextRequest(first, "target-alias", target)).toBeNull();
  cancelManagerContextRequest(first);
  expect(consumeManagerContextRequest(second, "target-alias", target)?.id).toBe(second);
});
