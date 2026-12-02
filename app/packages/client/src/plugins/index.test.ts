import { beforeAll, expect, test } from "vitest";
import { createPaseoClient } from "../index.js";

// RPC fixtures prepare the real dependency outside case timing.
beforeAll(async () => {
  await import("@getpaseo/protocol/validation/ws-outbound");
});

test("root client exposes plugin RPC wire calls, synchronous results, host denials and close rejection", async () => {
  let outcome: "success" | "denied" | "pending" = "success";
  const requests: Record<string, unknown>[] = [];
  let acknowledgeOpen!: () => void;
  const openReady = new Promise<void>((resolve) => {
    acknowledgeOpen = resolve;
  });
  let onopen: null | (() => void) = null;
  const socket = {
    readyState: 1,
    get onopen() {
      return onopen;
    },
    set onopen(handler: null | (() => void)) {
      onopen = handler;
      if (handler) acknowledgeOpen();
    },
    onmessage: null as null | ((event: { data: string }) => void),
    onclose: null as null | ((event: { code: number; reason: string }) => void),
    onerror: null as null | (() => void),
    send(data: string | ArrayBuffer | Uint8Array) {
      const frame = JSON.parse(String(data));
      if (frame.type === "hello") {
        this.onmessage?.({
          data: JSON.stringify({
            type: "session",
            message: {
              type: "status",
              payload: {
                status: "server_info",
                serverId: "plugin-test",
                hostname: null,
                version: null,
                features: {},
              },
            },
          }),
        });
      }
      if (frame.message?.type !== "plugin.rpc.invoke.request") return;
      const request = frame.message;
      requests.push(request);
      const response =
        outcome === "success"
          ? {
              type: "plugin.rpc.invoke.response",
              payload: { requestId: request.requestId, output: { tasks: [] } },
            }
          : {
              type: "rpc_error",
              payload: {
                requestId: request.requestId,
                requestType: request.type,
                error: "DEVELOPER_ACCESS_DENIED",
                code: "DEVELOPER_ACCESS_DENIED",
              },
            };
      if (outcome !== "pending")
        this.onmessage?.({ data: JSON.stringify({ type: "session", message: response }) });
    },
    close() {
      this.readyState = 3;
    },
  };
  const client = createPaseoClient({
    url: "ws://explicit-host.test",
    clientId: "explicit-owner",
    password: "explicit-test-password",
    webSocketFactory: () => socket,
    reconnect: { enabled: false },
  });
  const connected = client.connect();
  await Promise.race([openReady, connected]);
  expect(socket.onopen).toBeTypeOf("function");
  expect(socket.onmessage).toBeTypeOf("function");
  socket.onopen?.();
  await connected;
  try {
    const input = { projectId: "p", workspaceId: "w" };
    expect(await client.plugins.invoke("recipe", "list_tasks", input)).toEqual({ tasks: [] });
    expect(requests[0]).toMatchObject({
      type: "plugin.rpc.invoke.request",
      pluginId: "recipe",
      method: "list_tasks",
      input,
    });
    outcome = "denied";
    await expect(
      client.plugins.invoke("recipe", "add_task", { ...input, title: "Test" }),
    ).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
    outcome = "pending";
    const pending = client.plugins.invoke("recipe", "list_tasks", input);
    const rejected = expect(pending).rejects.toThrow();
    await client.close();
    await rejected;
    expect(requests).toHaveLength(3);
  } finally {
    await client.close();
  }
});
