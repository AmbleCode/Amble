import { describe, expect, test, vi } from "vitest";
import type { TemporaryContainerStatus } from "@getpaseo/protocol/temporary-containers";
import { createTemporaryContainersModel } from "./model";

const CONTAINER: TemporaryContainerStatus = {
  id: "abc123",
  name: "amble-tmp-abc123",
  image: "alpine:latest",
  state: "running",
  status: "Up 1 minute",
  createdAt: "2026-09-21T09:59:00.000Z",
  expiresAt: "2026-09-21T11:00:00.000Z",
};

function fixture(input?: { runtimeAvailable?: boolean }) {
  const runtimeAvailable = input?.runtimeAvailable ?? true;
  const client = {
    listTemporaryContainers: vi.fn().mockResolvedValue({
      runtime: { available: runtimeAvailable, runtime: "docker", version: "27.1.1" },
      containers: [CONTAINER],
    }),
    createTemporaryContainer: vi.fn().mockResolvedValue({ container: CONTAINER }),
    removeTemporaryContainer: vi.fn().mockResolvedValue({ containerId: "abc123", removed: true }),
  };
  const model = createTemporaryContainersModel();
  model.connect(client);
  return { model, client };
}

describe("temporary containers model", () => {
  test("refresh loads the runtime status and containers", async () => {
    const { model } = fixture();
    expect(model.getState().phase).toBe("idle");

    await model.refresh();

    expect(model.getState()).toMatchObject({
      phase: "ready",
      runtime: { available: true, runtime: "docker", version: "27.1.1" },
      containers: [CONTAINER],
      error: null,
    });
  });

  test("refresh reports a load failure when the host cannot answer", async () => {
    const { model, client } = fixture();
    client.listTemporaryContainers.mockRejectedValue(new Error("socket closed"));
    await model.refresh();
    expect(model.getState()).toMatchObject({ phase: "failed", error: "load" });
  });

  test("starts with the lightweight Alpine suggestion prefilled", () => {
    const { model } = fixture();
    expect(model.getState().image).toBe("alpine:latest");
  });

  test("create validates the image and optional name before calling the host", async () => {
    const { model, client } = fixture();
    model.setImage("");
    await model.create();
    expect(client.createTemporaryContainer).not.toHaveBeenCalled();
    expect(model.getState().fieldErrors.image).toBe("required");

    model.setImage("bad image");
    model.setName("bad name");
    await model.create();
    expect(model.getState().fieldErrors).toMatchObject({ image: "invalid", name: "invalid" });
    expect(client.createTemporaryContainer).not.toHaveBeenCalled();
  });

  test("create clears the optional name and reloads the list on success", async () => {
    const { model, client } = fixture();
    model.setImage("alpine:latest");
    model.setName("lint-job");
    model.setTtlMinutes(15);

    await model.create();

    expect(client.createTemporaryContainer).toHaveBeenCalledWith({
      image: "alpine:latest",
      name: "lint-job",
      ttlMinutes: 15,
    });
    expect(client.listTemporaryContainers).toHaveBeenCalledTimes(1);
    expect(model.getState()).toMatchObject({
      isCreating: false,
      image: "alpine:latest",
      name: "",
      formResetKey: 2,
      error: null,
    });
  });

  test("create refuses to call the host when no runtime is available", async () => {
    const { model, client } = fixture({ runtimeAvailable: false });
    await model.refresh();
    model.setImage("alpine:latest");

    await model.create();

    expect(model.getState().error).toBe("unavailable");
    expect(client.createTemporaryContainer).not.toHaveBeenCalled();
  });

  test("remove drops the container on success and reports a failure otherwise", async () => {
    const { model, client } = fixture();
    await model.refresh();
    await model.remove("abc123");
    expect(model.getState().containers).toEqual([]);

    client.removeTemporaryContainer.mockRejectedValue(new Error("no such container"));
    await model.remove("def456");
    expect(model.getState()).toMatchObject({ removingContainerId: null, error: "remove" });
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
