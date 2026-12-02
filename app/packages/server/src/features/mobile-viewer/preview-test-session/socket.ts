import { EventEmitter } from "node:events";
import type { WebSocket } from "ws";
import { WSInboundMessageSchema } from "@getpaseo/protocol/messages";
import type { WebSocketLike } from "../../../server/websocket-server.js";
import type { StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import type { ProjectScopePolicy } from "../../safety/project-scope-policy/index.js";
import { fixtureRequestAllowed, projectFixtureFrame } from "./policy.js";
import type { createFixtureCatalog } from "./catalog.js";

interface Dependencies {
  validate(): Promise<void>;
  agent(id: string): Promise<StoredAgentRecord | null>;
  resources: ProjectScopePolicy;
  admitSend(model: string): () => void;
  catalog: ReturnType<typeof createFixtureCatalog>;
  reserveIdentity(clientId: string): void;
}
async function forwardFrame(
  facade: EventEmitter,
  ws: WebSocket,
  data: Buffer,
  deps: Dependencies,
): Promise<void> {
  await deps.validate();
  const input: unknown = JSON.parse(data.toString());
  const frame = WSInboundMessageSchema.parse(input);
  if (frame.type === "hello") {
    deps.reserveIdentity(frame.clientId);
    facade.emit(
      "message",
      JSON.stringify({ ...frame, capabilities: { ...frame.capabilities, browserHost: undefined } }),
    );
    return;
  }
  if (frame.type === "ping") {
    facade.emit("message", data);
    return;
  }
  if (frame.type !== "session") throw new Error("PREVIEW_TEST_FRAME_DENIED");
  const message = frame.message;
  const catalogReply = deps.catalog.reply(message);
  if (catalogReply) {
    // The feature owns this Mock-only response; ordinary host catalog frames stay blocked.
    ws.send(JSON.stringify({ type: "session", message: catalogReply }));
    return;
  }
  let allowed = fixtureRequestAllowed(message, deps.catalog.modelIds);
  let model: string | undefined;
  if (allowed && "agentId" in message && typeof message.agentId === "string") {
    const agent = await deps.agent(message.agentId);
    allowed =
      !!agent &&
      agent.provider === "mock" &&
      typeof agent.config?.model === "string" &&
      deps.catalog.modelIds.has(agent.config.model) &&
      !!agent.lastUserMessageAt &&
      (await deps.resources.allowsAgent(agent.id));
    model = agent?.config?.model ?? undefined;
  }
  if (!allowed) {
    if ("requestId" in message)
      ws.send(
        JSON.stringify({
          type: "session",
          message: {
            type: "rpc_error",
            payload: {
              requestId: message.requestId,
              requestType: message.type,
              code: "PREVIEW_TEST_SCOPE",
              error:
                "This sample connection supports the Library and Mock chats. Use a trusted connection for host features.",
            },
          },
        }),
      );
    return;
  }
  if (message.type === "send_agent_message_request") {
    message.confirmRemoteAgent = true;
    const release = deps.admitSend(model!);
    try {
      facade.emit("message", JSON.stringify(frame));
    } finally {
      release();
    }
  } else facade.emit("message", JSON.stringify(frame));
}

/** A transport adapter keeps every core outgoing route behind the fixture gate. */
export function createFixtureSocket(ws: WebSocket, deps: Dependencies): WebSocketLike {
  const facade = new EventEmitter() as EventEmitter & WebSocketLike;
  Object.defineProperties(facade, {
    readyState: { get: () => ws.readyState },
    bufferedAmount: { get: () => ws.bufferedAmount },
  });
  facade.close = (code, reason) => ws.close(code, reason);
  facade.terminate = () => ws.terminate();
  let sending = Promise.resolve();
  let outboundCount = 0;
  facade.send = async (data, callback) => {
    if (++outboundCount > 64) {
      ws.close(4003, "PREVIEW_TEST_FRAME_LIMIT");
      callback?.(new Error("PREVIEW_TEST_FRAME_LIMIT"));
      return;
    }
    const previous = sending;
    let finish = () => {};
    sending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    try {
      await previous;
      await deps.validate();
      const input: unknown = typeof data === "string" ? JSON.parse(data) : null;
      const projected = projectFixtureFrame(input);
      if (projected && ws.readyState === 1)
        await new Promise<void>((resolve, reject) => {
          ws.send(JSON.stringify(projected), (error) => {
            if (error) reject(error);
            else resolve();
          });
        });
      callback?.();
    } catch {
      callback?.(new Error("PREVIEW_TEST_FRAME_DENIED"));
      ws.close(4003, "PREVIEW_TEST_FRAME_DENIED");
    } finally {
      outboundCount--;
      finish();
    }
  };
  ws.on("close", (...args) => facade.emit("close", ...args));
  ws.on("error", (error) => facade.emit("error", error));
  let queued = 0;
  let receiving = Promise.resolve();
  ws.on("message", (data, binary) => {
    if (binary || ++queued > 32) {
      ws.close(4003, "PREVIEW_TEST_FRAME_DENIED");
      return;
    }
    receiving = receiving
      .then(() => forwardFrame(facade, ws, Buffer.from(data.toString()), deps))
      .catch(() => {
        ws.close(4003, "PREVIEW_TEST_ACCESS_DENIED");
      })
      .finally(() => {
        queued--;
      });
  });
  return facade;
}
