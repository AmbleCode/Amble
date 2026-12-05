import { describe, expect, test, vi } from "vitest";
import { TemporaryContainersService } from "./service.js";
import type {
  RuntimeContainerRecord,
  RuntimeCreateInput,
  RuntimeListResult,
  TemporaryContainersRuntime,
} from "./runtime.js";

const CONTAINER: RuntimeContainerRecord = {
  id: "abc123",
  name: "amble-tmp-abc123",
  image: "alpine:latest",
  state: "running",
  status: "Up 1 minute",
  createdAt: "2026-09-21T09:59:00.000Z",
  expiresAt: "2026-09-21T11:00:00.000Z",
};

function fixture(overrides: Partial<TemporaryContainersRuntime> = {}) {
  const runtime: TemporaryContainersRuntime = {
    probe: vi.fn().mockResolvedValue({ available: true, runtime: "docker", version: "27.1.1" }),
    list: vi.fn().mockResolvedValue({
      status: { available: true, runtime: "docker", version: "27.1.1" },
      containers: [CONTAINER],
    } satisfies RuntimeListResult),
    create: vi.fn().mockResolvedValue(CONTAINER),
    remove: vi.fn().mockResolvedValue(true),
    action: vi.fn().mockResolvedValue(true),
    tool: vi.fn().mockResolvedValue({ output: "hello", truncated: false }),
    ...overrides,
  };
  return { service: new TemporaryContainersService({ runtime }), runtime };
}

describe("TemporaryContainersService", () => {
  test("list returns the runtime status and bounded container records", async () => {
    const { service } = fixture();
    await expect(service.list()).resolves.toEqual({
      runtime: { available: true, runtime: "docker", version: "27.1.1" },
      containers: [CONTAINER],
    });
  });

  test("tool validates input before dispatching it to the runtime", async () => {
    const { service, runtime } = fixture();
    await expect(
      service.tool({ containerId: "abc123", operation: "exec", command: "printf hello" }),
    ).resolves.toEqual({
      containerId: "abc123",
      operation: "exec",
      output: "hello",
      truncated: false,
    });
    expect(runtime.tool).toHaveBeenCalledWith(
      expect.objectContaining({
        containerId: "abc123",
        operation: "exec",
        command: "printf hello",
      }),
    );
    await expect(
      service.tool({ containerId: "abc123", operation: "list-files", path: "relative" }),
    ).rejects.toThrow();
  });

  test("list passes a runtime diagnostic through so the client can show it", async () => {
    const diagnostic = { code: "LIST_FAILED", message: "The host could not list containers." };
    const { service } = fixture({
      list: vi.fn().mockResolvedValue({
        status: { available: true, runtime: "docker", version: "27.1.1" },
        containers: [],
        diagnostic,
      } satisfies RuntimeListResult),
    });
    await expect(service.list()).resolves.toMatchObject({ diagnostic });
  });

  test("list forwards the running scope and maps published ports", async () => {
    const withPorts: RuntimeContainerRecord = { ...CONTAINER, ports: "0.0.0.0:8080->80/tcp" };
    const { service, runtime } = fixture({
      list: vi.fn().mockResolvedValue({
        status: { available: true, runtime: "docker", version: "27.1.1" },
        containers: [withPorts],
      } satisfies RuntimeListResult),
    });

    await expect(service.list("running")).resolves.toMatchObject({
      containers: [{ ports: "0.0.0.0:8080->80/tcp" }],
    });
    expect(runtime.list).toHaveBeenCalledWith("running");
  });

  test("create validates the image and name and forwards the ttl in minutes", async () => {
    const { service, runtime } = fixture();
    await expect(
      service.create({ image: "alpine:latest", name: "lint-job", ttlMinutes: 15 }),
    ).resolves.toEqual({ container: CONTAINER });
    expect(runtime.create).toHaveBeenCalledWith({
      image: "alpine:latest",
      name: "lint-job",
      ttlMinutes: 15,
    } satisfies RuntimeCreateInput);
  });

  test("create rejects an invalid image or name before reaching the runtime", async () => {
    const { service, runtime } = fixture();
    await expect(service.create({ image: "bad image", ttlMinutes: 60 })).rejects.toThrow();
    await expect(
      service.create({ image: "alpine:latest", name: "bad name", ttlMinutes: 60 }),
    ).rejects.toThrow();
    expect(runtime.create).not.toHaveBeenCalled();
  });

  test("remove reports whether an owned container was removed", async () => {
    const { service, runtime } = fixture({ remove: vi.fn().mockResolvedValue(false) });
    await expect(service.remove({ containerId: "abc123" })).resolves.toEqual({
      containerId: "abc123",
      removed: false,
    });
    expect(runtime.remove).toHaveBeenCalledWith("abc123");
  });

  test("remove rejects an invalid container id before reaching the runtime", async () => {
    const { service, runtime } = fixture();
    await expect(service.remove({ containerId: "bad id" })).rejects.toThrow();
    expect(runtime.remove).not.toHaveBeenCalled();
  });

  test("validates and forwards a lifecycle action", async () => {
    const { service, runtime } = fixture();
    await expect(service.action({ containerId: "abc123", action: "restart" })).resolves.toEqual({
      containerId: "abc123",
      action: "restart",
      succeeded: true,
    });
    expect(runtime.action).toHaveBeenCalledWith("abc123", "restart");
    await expect(service.action({ containerId: "abc123", action: "exec" })).rejects.toThrow();
  });
});
