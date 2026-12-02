import { describe, expect, test } from "vitest";
import {
  ContainerActionRequestSchema,
  ContainerActionResponseSchema,
  ContainerToolRequestSchema,
  ContainerToolResponseSchema,
  TemporaryContainerCreateRequestSchema,
  TemporaryContainerCreateResponseSchema,
  TemporaryContainerListRequestSchema,
  TemporaryContainerListResponseSchema,
  TemporaryContainerRemoveRequestSchema,
  TemporaryContainerRemoveResponseSchema,
} from "./temporary-containers.js";

const STATUS = {
  id: "abc123",
  name: "amble-tmp-abc123",
  image: "alpine:latest",
  state: "running",
  status: "Up 1 minute",
  createdAt: "2026-09-21T09:59:00.000Z",
  expiresAt: "2026-09-21T11:00:00.000Z",
};

describe("temporary containers protocol", () => {
  test("accepts a bounded list request and response", () => {
    expect(
      TemporaryContainerListRequestSchema.parse({
        type: "sandbox.container.list.request",
        requestId: "r1",
      }),
    ).toBeTruthy();
    const parsed = TemporaryContainerListResponseSchema.parse({
      type: "sandbox.container.list.response",
      payload: {
        requestId: "r1",
        runtime: { available: true, runtime: "podman", version: "5.0.1" },
        containers: [STATUS],
      },
    });
    expect(parsed.payload.containers).toHaveLength(1);
  });

  test("accepts the read-only running scope and carries published ports", () => {
    expect(
      TemporaryContainerListRequestSchema.parse({
        type: "sandbox.container.list.request",
        requestId: "r4",
        scope: "running",
      }),
    ).toMatchObject({ scope: "running" });
    const parsed = TemporaryContainerListResponseSchema.parse({
      type: "sandbox.container.list.response",
      payload: {
        requestId: "r4",
        runtime: { available: true, runtime: "docker", version: "27.1.1" },
        containers: [{ ...STATUS, ports: "0.0.0.0:8080->80/tcp" }],
      },
    });
    expect(parsed.payload.containers[0]?.ports).toBe("0.0.0.0:8080->80/tcp");
    expect(
      TemporaryContainerListRequestSchema.parse({
        type: "sandbox.container.list.request",
        requestId: "r4",
        scope: "all",
      }),
    ).toMatchObject({ scope: "all" });
  });

  test("rejects an unknown runtime and an unknown response field", () => {
    expect(
      TemporaryContainerListResponseSchema.safeParse({
        type: "sandbox.container.list.response",
        payload: {
          requestId: "r1",
          runtime: { available: true, runtime: "containerd", version: "2" },
          containers: [],
        },
      }).success,
    ).toBe(false);
    expect(
      TemporaryContainerListResponseSchema.safeParse({
        type: "sandbox.container.list.response",
        payload: {
          requestId: "r1",
          runtime: { available: false, runtime: null, version: null },
          containers: [],
          command: "docker ps",
        },
      }).success,
    ).toBe(false);
  });

  test("accepts a create request with a ttl and rejects unsafe names or images", () => {
    expect(
      TemporaryContainerCreateRequestSchema.parse({
        type: "sandbox.container.create.request",
        requestId: "r2",
        image: "ghcr.io/example/tool:v1",
        name: "lint-job",
        ttlMinutes: 15,
      }),
    ).toMatchObject({ ttlMinutes: 15 });
    expect(
      TemporaryContainerCreateRequestSchema.safeParse({
        type: "sandbox.container.create.request",
        requestId: "r2",
        image: "alpine:latest",
        name: "../escape",
        ttlMinutes: 15,
      }).success,
    ).toBe(false);
    expect(
      TemporaryContainerCreateRequestSchema.safeParse({
        type: "sandbox.container.create.request",
        requestId: "r2",
        image: "alpine:latest; rm -rf /",
        ttlMinutes: 15,
      }).success,
    ).toBe(false);
    expect(
      TemporaryContainerCreateRequestSchema.safeParse({
        type: "sandbox.container.create.request",
        requestId: "r2",
        image: "alpine:latest",
        ttlMinutes: 0,
      }).success,
    ).toBe(false);
    expect(
      TemporaryContainerCreateRequestSchema.safeParse({
        type: "sandbox.container.create.request",
        requestId: "r2",
        image: "alpine:latest",
        ttlMinutes: 1441,
      }).success,
    ).toBe(false);
  });

  test("create response carries the created record and no runtime output", () => {
    const parsed = TemporaryContainerCreateResponseSchema.parse({
      type: "sandbox.container.create.response",
      payload: { requestId: "r2", container: STATUS },
    });
    expect(parsed.payload.container.id).toBe("abc123");
    expect(
      TemporaryContainerCreateResponseSchema.safeParse({
        type: "sandbox.container.create.response",
        payload: { requestId: "r2", container: STATUS, stdout: "abc123" },
      }).success,
    ).toBe(false);
  });

  test("remove accepts a container id and reports the outcome", () => {
    expect(
      TemporaryContainerRemoveRequestSchema.parse({
        type: "sandbox.container.remove.request",
        requestId: "r3",
        containerId: "abc123",
      }),
    ).toBeTruthy();
    expect(
      TemporaryContainerRemoveResponseSchema.parse({
        type: "sandbox.container.remove.response",
        payload: { requestId: "r3", containerId: "abc123", removed: true },
      }).payload,
    ).toMatchObject({ removed: true });
    expect(
      TemporaryContainerRemoveRequestSchema.safeParse({
        type: "sandbox.container.remove.request",
        requestId: "r3",
        containerId: "abc 123",
      }).success,
    ).toBe(false);
  });

  test("accepts bounded lifecycle actions", () => {
    expect(
      ContainerActionRequestSchema.parse({
        type: "sandbox.container.action.request",
        requestId: "r5",
        containerId: "abc123",
        action: "restart",
      }),
    ).toMatchObject({ action: "restart" });
    expect(
      ContainerActionResponseSchema.parse({
        type: "sandbox.container.action.response",
        payload: {
          requestId: "r5",
          containerId: "abc123",
          action: "restart",
          succeeded: true,
        },
      }).payload,
    ).toMatchObject({ succeeded: true });
    expect(
      ContainerActionRequestSchema.safeParse({
        type: "sandbox.container.action.request",
        requestId: "r5",
        containerId: "abc123",
        action: "exec",
      }).success,
    ).toBe(false);
  });

  test("validates bounded container tool requests and responses", () => {
    expect(
      ContainerToolRequestSchema.parse({
        type: "sandbox.container.tool.request",
        requestId: "r6",
        containerId: "abc123",
        operation: "exec",
        command: "printf hello",
      }),
    ).toMatchObject({ operation: "exec" });
    expect(
      ContainerToolRequestSchema.safeParse({
        type: "sandbox.container.tool.request",
        requestId: "r6",
        containerId: "abc123",
        operation: "list-files",
        path: "relative/path",
      }).success,
    ).toBe(false);
    expect(
      ContainerToolRequestSchema.safeParse({
        type: "sandbox.container.tool.request",
        requestId: "r6",
        containerId: "abc123",
        operation: "logs",
        tail: 2001,
      }).success,
    ).toBe(false);
    expect(
      ContainerToolResponseSchema.parse({
        type: "sandbox.container.tool.response",
        payload: {
          requestId: "r6",
          containerId: "abc123",
          operation: "exec",
          output: "hello",
          truncated: false,
        },
      }).payload.output,
    ).toBe("hello");
  });
});
