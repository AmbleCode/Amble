import { describe, expect, test, vi } from "vitest";
import type { TemporaryContainerStatus } from "@getpaseo/protocol/temporary-containers";
import { createContainerInventoryModel } from "./inventory-model";

const CONTAINER: TemporaryContainerStatus = {
  id: "web1",
  name: "web",
  image: "nginx:latest",
  state: "running",
  status: "Up 5 minutes",
  ports: "0.0.0.0:8080->80/tcp",
  createdAt: "2026-09-21T09:00:00.000Z",
  expiresAt: null,
};

function fixture() {
  const client = {
    listTemporaryContainers: vi.fn().mockResolvedValue({
      runtime: { available: true, runtime: "docker", version: "27.1.1" },
      containers: [CONTAINER],
    }),
    manageContainer: vi.fn().mockResolvedValue({
      containerId: CONTAINER.id,
      action: "stop",
      succeeded: true,
    }),
  };
  const model = createContainerInventoryModel();
  model.connect(client);
  return { model, client };
}

describe("container inventory model", () => {
  test("refresh requests the running scope and maps the containers", async () => {
    const { model, client } = fixture();
    expect(model.getState().phase).toBe("idle");

    await model.refresh();

    expect(client.listTemporaryContainers).toHaveBeenCalledWith({ scope: "running" });
    expect(model.getState()).toMatchObject({
      phase: "ready",
      runtime: { available: true, runtime: "docker", version: "27.1.1" },
      containers: [CONTAINER],
      error: null,
    });
    expect(model.getState().containers[0]?.ports).toBe("0.0.0.0:8080->80/tcp");
  });

  test("uses the all scope on management hosts and refreshes after an action", async () => {
    const { model, client } = fixture();
    model.connect(client, "all");

    await model.refresh();
    await model.act("web1", "stop");

    expect(client.listTemporaryContainers).toHaveBeenCalledWith({ scope: "all" });
    expect(client.manageContainer).toHaveBeenCalledWith({ containerId: "web1", action: "stop" });
    expect(model.getState()).toMatchObject({ actingContainerId: null, actionError: false });
  });

  test("an absent runtime is kept as data so the view can say it is unavailable", async () => {
    const { model, client } = fixture();
    client.listTemporaryContainers.mockResolvedValue({
      runtime: { available: false, runtime: null, version: null },
      containers: [],
    });

    await model.refresh();

    expect(model.getState()).toMatchObject({
      phase: "ready",
      runtime: { available: false, runtime: null, version: null },
      containers: [],
      error: null,
    });
  });

  test("an available runtime with no running containers is an empty success", async () => {
    const { model, client } = fixture();
    client.listTemporaryContainers.mockResolvedValue({
      runtime: { available: true, runtime: "docker", version: "27.1.1" },
      containers: [],
    });

    await model.refresh();

    expect(model.getState()).toMatchObject({ phase: "ready", containers: [], error: null });
  });

  test("a diagnostic is a load failure, not an empty success", async () => {
    const { model, client } = fixture();
    client.listTemporaryContainers.mockResolvedValue({
      runtime: { available: true, runtime: "docker", version: "27.1.1" },
      containers: [CONTAINER],
      diagnostic: { code: "LIST_FAILED", message: "The host could not list running containers." },
    });

    await model.refresh();

    expect(model.getState()).toMatchObject({ phase: "ready", containers: [], error: "load" });
  });

  test("distinguishes a denied grant from a read failure", async () => {
    const { model, client } = fixture();
    client.listTemporaryContainers.mockRejectedValue(
      Object.assign(new Error("denied"), { code: "TEMPORARY_CONTAINERS_DENIED" }),
    );
    await model.refresh();
    expect(model.getState()).toMatchObject({ phase: "failed", error: "denied" });

    // The session router refuses a narrower grant before dispatch with no code.
    client.listTemporaryContainers.mockRejectedValue(
      new Error("Session is not authorized for sandbox.container.list.request"),
    );
    await model.refresh();
    expect(model.getState()).toMatchObject({ phase: "failed", error: "denied" });

    client.listTemporaryContainers.mockRejectedValue(new Error("socket closed"));
    await model.refresh();
    expect(model.getState()).toMatchObject({ phase: "failed", error: "load" });
  });

  test("a reconnect discards a response that arrives for the previous host", async () => {
    const { model, client } = fixture();
    type ListResult = Awaited<ReturnType<typeof client.listTemporaryContainers>>;
    const deferred: { resolve: ((value: ListResult) => void) | null } = { resolve: null };
    client.listTemporaryContainers.mockImplementation(
      () =>
        new Promise<ListResult>((resolve) => {
          deferred.resolve = resolve;
        }),
    );
    const pending = model.refresh();
    model.connect(null);
    deferred.resolve?.({
      runtime: { available: true, runtime: "docker", version: "27.1.1" },
      containers: [CONTAINER],
    });
    await pending;

    expect(model.getState()).toMatchObject({ phase: "idle", containers: [], runtime: null });
  });
});
