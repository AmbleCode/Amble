import { expect, test, vi } from "vitest";
import type {
  EnvironmentData,
  EnvironmentSnapshot,
} from "@getpaseo/protocol/workspace-environments";
import { WorkspaceEnvironmentsHostModels } from "./host-models";

const scope = { projectId: "project", workspaceId: "workspace" };
const snapshot: EnvironmentSnapshot = {
  kind: "snapshot",
  catalog: { version: 1, recipes: [] },
  catalogHash: "a".repeat(64),
  contents: '{"version":1,"recipes":[]}',
  runtime: null,
  diagnostic: null,
};

test("provider-owned models retain drafts only within the exact host/project/workspace scope", () => {
  const cache = new WorkspaceEnvironmentsHostModels({
    hostIds: () => new Set(["a", "b"]),
    authorized: () => true,
  });
  const a = cache.get("a", scope);
  a.setDraft("draft for computer A");
  a.detachPorts();
  expect(cache.get("a", scope)).toBe(a);
  expect(cache.get("a", scope).getSnapshot().draft.text).toBe("draft for computer A");
  expect(cache.get("b", scope)).not.toBe(a);
  expect(cache.get("a", { ...scope, projectId: "other" })).not.toBe(a);
  cache.dispose();
});

test("host removal disposes its model, drops old component ports and refuses late source data", async () => {
  let hosts = new Set(["a"]);
  const cache = new WorkspaceEnvironmentsHostModels({
    hostIds: () => hosts,
    authorized: () => true,
  });
  const a = cache.get("a", scope);
  let resolve!: (value: EnvironmentData) => void;
  a.bindPorts({
    client: {
      request: () =>
        new Promise((done) => {
          resolve = done;
        }),
    },
    openConnection: vi.fn(),
  });
  const pending = a.refresh();
  hosts = new Set();
  cache.synchronize();
  resolve({ ...snapshot, contents: "PRIVATE_LATE_SOURCE" });
  await pending;
  expect(a.getSnapshot().load.snapshot).toBeNull();
  expect(JSON.stringify(a.getSnapshot())).not.toContain("PRIVATE_LATE_SOURCE");
  hosts = new Set(["a"]);
  cache.synchronize();
  expect(cache.get("a", scope)).not.toBe(a);
  cache.dispose();
});

test("permission revocation fences pending requests and detaches ports while preserving the user's draft", async () => {
  let allowed = true;
  const cache = new WorkspaceEnvironmentsHostModels({
    hostIds: () => new Set(["a"]),
    authorized: () => allowed,
  });
  const model = cache.get("a", scope);
  const request = vi.fn().mockResolvedValue(snapshot);
  model.bindPorts({ client: { request }, openConnection: vi.fn() });
  await model.refresh();
  model.setDraft("unsaved user draft");
  let resolve!: (value: EnvironmentData) => void;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = model.refresh();
  allowed = false;
  cache.synchronize();
  resolve({ ...snapshot, contents: "PRIVATE_REVOKED_SOURCE" });
  await pending;
  expect(model.getSnapshot().load.snapshot).toBeNull();
  expect(model.getSnapshot().review).toBeNull();
  expect(model.getSnapshot().draft.text).toBe("unsaved user draft");
  const calls = request.mock.calls.length;
  await model.connect();
  expect(request).toHaveBeenCalledTimes(calls);
  allowed = true;
  cache.synchronize();
  expect(cache.get("a", scope)).toBe(model);
  model.bindPorts({ client: { request }, openConnection: vi.fn() });
  model.setAvailability(true, true);
  await vi.waitFor(() => expect(model.getSnapshot().load.status).toBe("loaded"));
  expect(model.getSnapshot().draft.text).toBe("unsaved user draft");
  cache.dispose();
});
