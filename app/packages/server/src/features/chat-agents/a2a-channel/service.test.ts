import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createA2AService, type A2AService } from "./service.js";

const admission = { assertCurrent() {} };

async function setup(): Promise<{ service: A2AService; token: string; second: string }> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "a2a-service-"));
  const service = createA2AService({
    directory,
    execution: {
      async authorize() {
        return true;
      },
      async create() {
        return { agentId: "agent-1", workspaceId: "workspace-1" };
      },
      async run() {
        return { status: "completed", text: "done with sk-abcdefghijklmnopqrstuvwx" };
      },
      async cancel() {},
    },
    defaultProvider: "claude",
    routePath: "/api/a2a",
  });
  await service.start();
  await service.configure(
    { enabled: true, publicWebhookUrl: "https://host.example/api/a2a" },
    admission,
  );
  const first = await service.createPeer(
    { name: "hermes", projectId: null, perMinute: 20, perDay: 200 },
    admission,
  );
  const second = await service.createPeer(
    { name: "other", projectId: null, perMinute: 20, perDay: 200 },
    admission,
  );
  return { service, token: first.token, second: second.token };
}

function rpc(token: string, body: unknown) {
  return {
    headers: new Headers({ authorization: `Bearer ${token}`, "content-type": "application/json" }),
    body: JSON.stringify(body),
    source: "203.0.113.9",
  };
}
const send = (token: string, messageId: string, text = "hello", extra = {}) =>
  rpc(token, {
    jsonrpc: "2.0",
    id: "req-1",
    method: "SendMessage",
    params: {
      message: {
        messageId,
        role: "ROLE_USER",
        parts: [{ text }],
        ...extra,
      },
    },
  });

describe("A2A service", () => {
  it("serves a card only after the owner enables it, with no peer names or tokens", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "a2a-card-"));
    const service = createA2AService({
      directory,
      execution: {
        async authorize() {
          return true;
        },
        async create() {
          return { agentId: "a", workspaceId: "w" };
        },
        async run() {
          return { status: "completed", text: "" };
        },
        async cancel() {},
      },
      defaultProvider: "claude",
      routePath: "/api/a2a",
    });
    await service.start();
    expect((await service.handleCard()).status).toBe(404);
    await service.configure(
      { enabled: true, publicWebhookUrl: "https://host.example/api/a2a" },
      admission,
    );
    await service.createPeer(
      { name: "hermes", projectId: null, perMinute: 20, perDay: 200 },
      admission,
    );
    const card = JSON.parse((await service.handleCard()).body);
    expect(card.url).toBe("https://host.example/api/a2a");
    expect(card.capabilities).toEqual({
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
    });
    expect(card.skills.map((skill: { id: string }) => skill.id)).toEqual(["general-chat"]);
    expect(JSON.stringify(card)).not.toContain("hermes");
  });

  it("refuses JSON-RPC without a peer token", async () => {
    const { service } = await setup();
    const response = await service.handleRpc({
      headers: new Headers(),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "GetTask", params: {} }),
      source: "203.0.113.9",
    });
    expect(response.status).toBe(401);
  });

  it("accepts a task and returns the redacted result through GetTask", async () => {
    const { service, token } = await setup();
    const response = await service.handleRpc(send(token, "m1"));
    expect(response.status).toBe(200);
    const payload = JSON.parse(response.body);
    expect(payload.result.task.status.state).toBe("TASK_STATE_WORKING");
    await service.drain();
    const polled = JSON.parse(
      (
        await service.handleRpc(
          rpc(token, {
            jsonrpc: "2.0",
            id: "poll",
            method: "GetTask",
            params: { id: payload.result.task.id },
          }),
        )
      ).body,
    );
    expect(polled.result.task.status.state).toBe("TASK_STATE_COMPLETED");
    expect(polled.result.task.artifacts[0].parts[0].text).not.toContain("sk-abcdefghijklmnop");
  });

  it("keeps tasks private to the peer that created them", async () => {
    const { service, token, second } = await setup();
    const created = JSON.parse((await service.handleRpc(send(token, "m2"))).body);
    const other = JSON.parse(
      (
        await service.handleRpc(
          rpc(second, {
            jsonrpc: "2.0",
            id: "poll",
            method: "GetTask",
            params: { id: created.result.task.id },
          }),
        )
      ).body,
    );
    expect(other.error.code).toBe(-32001);
  });

  it("refuses cancellation and commands instead of pretending", async () => {
    const { service, token } = await setup();
    const cancel = JSON.parse(
      (
        await service.handleRpc(
          rpc(token, { jsonrpc: "2.0", id: 2, method: "CancelTask", params: { id: "x" } }),
        )
      ).body,
    );
    expect(cancel.error.code).toBe(-32004);
    const command = JSON.parse((await service.handleRpc(send(token, "m3", "/restart"))).body);
    expect(command.result.task.status.state).toBe("TASK_STATE_REJECTED");
    expect(command.result.task.status.message.parts[0].text).toContain("tasks, not commands");
  });

  it("rejects a task that has already hopped three times", async () => {
    const { service, token } = await setup();
    const result = JSON.parse(
      (await service.handleRpc(send(token, "m4", "hello", { metadata: { "amble.hop": 3 } }))).body,
    );
    expect(result.result.task.status.state).toBe("TASK_STATE_REJECTED");
    expect(result.result.task.status.message.parts[0].text).toContain("too many hops");
  });

  it("returns the same task for a repeated message id", async () => {
    const { service, token } = await setup();
    const first = JSON.parse((await service.handleRpc(send(token, "m5"))).body);
    const again = JSON.parse((await service.handleRpc(send(token, "m5"))).body);
    expect(again.result.task.id).toBe(first.result.task.id);
  });

  it("refuses unknown methods and unsupported push configuration", async () => {
    const { service, token } = await setup();
    const unknown = JSON.parse(
      (await service.handleRpc(rpc(token, { jsonrpc: "2.0", id: 3, method: "Nope", params: {} })))
        .body,
    );
    expect(unknown.error.code).toBe(-32601);
    const push = JSON.parse(
      (
        await service.handleRpc(
          rpc(token, {
            jsonrpc: "2.0",
            id: 4,
            method: "CreateTaskPushNotificationConfig",
            params: {},
          }),
        )
      ).body,
    );
    expect(push.error.code).toBe(-32003);
  });

  it("refuses to add a peer before an A2A address exists", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "a2a-noaddr-"));
    const service = createA2AService({
      directory,
      execution: {
        async authorize() {
          return true;
        },
        async create() {
          return { agentId: "a", workspaceId: "w" };
        },
        async run() {
          return { status: "completed", text: "" };
        },
        async cancel() {},
      },
      defaultProvider: "claude",
      routePath: "/api/a2a",
    });
    await service.start();
    await expect(
      service.createPeer(
        { name: "hermes", projectId: null, perMinute: 20, perDay: 200 },
        admission,
      ),
    ).rejects.toThrow("Public HTTPS address");
  });
});
