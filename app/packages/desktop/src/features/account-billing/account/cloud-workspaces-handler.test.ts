import { describe, expect, it, vi } from "vitest";
import { createAccountCloudWorkspacesHandler } from "./cloud-workspaces-handler.js";
import { CloudWorkspaceTransportError } from "@getpaseo/client/cloud-workspaces";
import type { CloudWorkspaceBridgeRequest } from "@getpaseo/protocol/cloud-workspaces";

function fixture() {
  const identity = {
    userId: "one",
    generation: 1,
    accessToken: "private-account-token",
    signal: new AbortController().signal,
  };
  const deps = {
    trusted: vi.fn(() => true),
    identity: vi.fn(async () => identity),
    current: vi.fn(() => true),
    webAccessEnabled: vi.fn(async () => true),
    exchange: vi.fn(
      async (_request: unknown, _identity: unknown): Promise<unknown> => ({
        computers: [],
      }),
    ),
  };
  return { identity, deps, handler: createAccountCloudWorkspacesHandler(deps) };
}
describe("cloud account bridge", () => {
  const requests: CloudWorkspaceBridgeRequest[] = [
    { action: "catalog" },
    { action: "list" },
    { action: "checkpoint-grants" },
    { action: "get", id: "cloud-one" },
    {
      action: "create",
      requestId: "request-one",
      input: {
        name: "Cloud work",
        projectId: "project-one",
        region: "test",
        sizeId: "small",
        storageGiB: 10,
        acknowledgeCloudExecution: true,
      },
    },
    ...(["start", "reconcile", "connection"] as const).map((action) => ({
      action,
      id: "cloud-one",
      requestId: "request-one",
      input: { expectedRevision: 1 },
    })),
    {
      action: "stop",
      id: "cloud-one",
      requestId: "request-one",
      input: {
        expectedRevision: 1,
        confirmStopActiveTasks: false,
        confirmStopUnknownWorkload: false,
      },
    },
    {
      action: "delete",
      id: "cloud-one",
      requestId: "request-one",
      input: { expectedRevision: 1, confirmDelete: true, deleteStorage: false },
    },
    {
      action: "budget",
      requestId: "request-one",
      input: { budgetCents: 100, acknowledgeStorageCharges: true },
    },
    {
      action: "checkpoint-binding",
      id: "cloud-one",
      requestId: "request-one",
      input: {
        sourceHostId: "source-one",
        localWorkspaceId: "workspace-one",
        localProjectId: "project-one",
      },
    },
  ];
  it.each(requests)(
    "requires this computer's Web Access before $action dispatch",
    async (request) => {
      const { deps, handler } = fixture();
      deps.webAccessEnabled.mockResolvedValue(false);
      await expect(handler({}, request)).rejects.toThrow("WEB_ACCESS_UNAVAILABLE");
      expect(deps.exchange).not.toHaveBeenCalled();
    },
  );
  it("fails closed when this computer's Web Access cannot be read and recovers when enabled", async () => {
    const { deps, handler } = fixture();
    deps.webAccessEnabled.mockRejectedValueOnce(new Error("private daemon details"));
    await expect(handler({}, { action: "list" })).rejects.toThrow("WEB_ACCESS_UNAVAILABLE");
    expect(deps.exchange).not.toHaveBeenCalled();
    await expect(handler({}, { action: "list" })).resolves.toEqual({ computers: [] });
  });
  it.each([false, true])(
    "retires in-flight Cloud replies when Web Access is disabled (transport failure: %s)",
    async (failed) => {
      const { deps, handler } = fixture();
      deps.exchange.mockImplementation(async () => {
        deps.webAccessEnabled.mockResolvedValue(false);
        if (failed) throw new Error("private service failure");
        return { computers: [] };
      });
      await expect(handler({}, { action: "list" })).rejects.toThrow("WEB_ACCESS_UNAVAILABLE");
    },
  );
  it("rechecks account authority after reading Web Access and before network dispatch", async () => {
    const { deps, handler } = fixture();
    deps.webAccessEnabled.mockImplementation(async () => {
      deps.current.mockReturnValue(false);
      return true;
    });
    await expect(handler({}, { action: "list" })).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
    expect(deps.exchange).not.toHaveBeenCalled();
  });
  it("authenticates trusted frame before identity or input parsing", async () => {
    const { deps, handler } = fixture();
    deps.trusted.mockReturnValue(false);
    await expect(handler({}, { action: "bad" })).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
    expect(deps.identity).not.toHaveBeenCalled();
    expect(deps.exchange).not.toHaveBeenCalled();
    expect(deps.webAccessEnabled).not.toHaveBeenCalled();
  });
  it("rejects renderer credentials and arbitrary destination fields", async () => {
    const { deps, handler } = fixture();
    await expect(handler({}, { action: "list", accessToken: "forged" })).rejects.toThrow(
      "CLOUD_CONTROL_REQUEST_INVALID",
    );
    expect(deps.exchange).not.toHaveBeenCalled();
  });
  it("retires replies after account signout/change", async () => {
    const { deps, handler } = fixture();
    deps.exchange.mockImplementation(async () => {
      deps.current.mockReturnValue(false);
      return { computers: [] };
    });
    await expect(handler({}, { action: "list" })).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  });
  it.each(["account", "web-access"])("retires a grant probe after %s revocation", async (gate) => {
    const { deps, handler } = fixture();
    deps.exchange.mockImplementation(async () => {
      if (gate === "account") deps.current.mockReturnValue(false);
      else deps.webAccessEnabled.mockResolvedValue(false);
      return { grants: [] };
    });
    await expect(handler({}, { action: "checkpoint-grants" })).rejects.toThrow(
      gate === "account" ? "ACCOUNT_AUTH_REQUIRED" : "WEB_ACCESS_UNAVAILABLE",
    );
  });
  it("keeps account credentials and private causes out of IPC errors", async () => {
    const { deps, handler } = fixture();
    deps.exchange.mockRejectedValue(new Error("private-account-token and source"));
    await expect(handler({}, { action: "list" })).rejects.toThrow("CLOUD_CONTROL_REQUEST_FAILED");
    deps.exchange.mockRejectedValue(
      new CloudWorkspaceTransportError("CLOUD_CONTROL_OUTCOME_UNKNOWN", false, "operation-a"),
    );
    expect(await handler({}, { action: "list" })).toEqual({
      error: {
        code: "CLOUD_CONTROL_OUTCOME_UNKNOWN",
        message: "Cloud computer request could not be completed.",
        retryable: false,
        operationId: "operation-a",
      },
    });
  });
});
