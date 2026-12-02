import { randomUUID } from "node:crypto";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { A2APeerStatus } from "@getpaseo/protocol/a2a-channel";
import type { ChannelAgentPlatform } from "@getpaseo/protocol/channel-agent";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import {
  safeChannelText,
  type ChannelExecution,
  type ChannelInboundMessage,
  type ChannelManagementAdmission,
} from "../channel-agent/index.js";
import { wrapUntrusted } from "../channel-agent/index.js";
import { createA2APeerStore } from "./peers.js";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_TEXT_BYTES = 64 * 1024;
const MAX_HOP = 3;
const TASK_TIMEOUT_MS = 600_000;
const RETENTION_MS = 86_400_000;
const MAX_TASKS = 500;

/**
 * The provider an A2A peer task starts when its request does not name one. The channel feature
 * owns this default so the generic server bootstrap carries no provider id (the terminal-hook
 * architecture check keeps provider names in their feature).
 */
export const DEFAULT_A2A_PROVIDER = "claude";

const Settings = z
  .object({
    enabled: z.boolean(),
    publicWebhookUrl: z.string().max(2048).url().optional(),
  })
  .strict();

type TaskState =
  | "TASK_STATE_SUBMITTED"
  | "TASK_STATE_WORKING"
  | "TASK_STATE_COMPLETED"
  | "TASK_STATE_FAILED"
  | "TASK_STATE_REJECTED";

interface Task {
  id: string;
  contextId: string;
  peerId: string;
  messageId: string;
  state: TaskState;
  createdAt: number;
  updatedAt: number;
  hop: number;
  text?: string;
  detail?: string;
}

export interface A2ARequest {
  headers: { get(name: string): string | null };
  body: string;
  source: string;
}
export interface A2AResponse {
  status: number;
  body: string;
  contentType: string;
}

const rpcError = (id: unknown, code: number, message: string): A2AResponse => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }),
});
const rpcResult = (id: unknown, result: unknown): A2AResponse => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify({ jsonrpc: "2.0", id: id ?? null, result }),
});

/** Credential-shaped strings never leave this host inside a peer artifact. */
export function redactA2AOutput(value: string): string {
  return safeChannelText(value)
    .replace(/\b(?:sk|pk|ghp|gho|ghs|ghu|xox[baprs])[-_][A-Za-z0-9_-]{16,}\b/gu, "[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/gu, "[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gu, "Bearer [redacted]")
    .replace(/\b[A-Fa-f0-9]{40,}\b/gu, "[redacted]")
    .replace(/\b[A-Za-z0-9+/]{48,}={0,2}\b/gu, "[redacted]");
}

export interface A2AService {
  start(): Promise<void>;
  dispose(): Promise<void>;
  drain(): Promise<void>;
  status(): {
    enabled: boolean;
    publicWebhookUrl?: string;
    routePath: string;
    peers: A2APeerStatus[];
  };
  configure(
    input: { enabled: boolean; publicWebhookUrl?: string },
    admission: ChannelManagementAdmission,
  ): Promise<{ enabled: boolean }>;
  createPeer(
    input: { name: string; projectId: string | null; perMinute: number; perDay: number },
    admission: ChannelManagementAdmission,
  ): Promise<{ peer: A2APeerStatus; token: string }>;
  removePeer(peerId: string, admission: ChannelManagementAdmission): Promise<void>;
  handleCard(): Promise<A2AResponse>;
  handleRpc(request: A2ARequest): Promise<A2AResponse>;
}

export function createA2AService(deps: {
  directory: string;
  execution: ChannelExecution;
  defaultProvider: string;
  routePath: string;
  now?: () => number;
  onDiagnostic?: (code: string) => void;
}): A2AService {
  const now = deps.now ?? Date.now;
  const settingsFile = path.join(deps.directory, "a2a.json");
  const peers = createA2APeerStore({ file: path.join(deps.directory, "peers.json"), now });
  let settings: z.infer<typeof Settings> = { enabled: false };
  let started = false;
  const tasks = new Map<string, Task>();
  const pending = new Set<Promise<void>>();
  const aborts = new Set<AbortController>();

  const persist = () => writePrivateFileAtomicSync(settingsFile, `${JSON.stringify(settings)}\n`);

  function prune() {
    const cutoff = now() - RETENTION_MS;
    for (const [id, task] of tasks)
      if (
        (task.state === "TASK_STATE_COMPLETED" ||
          task.state === "TASK_STATE_FAILED" ||
          task.state === "TASK_STATE_REJECTED") &&
        task.updatedAt < cutoff
      )
        tasks.delete(id);
    while (tasks.size > MAX_TASKS) {
      const oldest = [...tasks.values()].sort((left, right) => left.createdAt - right.createdAt)[0];
      if (!oldest) break;
      tasks.delete(oldest.id);
    }
  }

  function taskJson(task: Task): Record<string, unknown> {
    return {
      id: task.id,
      contextId: task.contextId,
      status: {
        state: task.state,
        timestamp: new Date(task.updatedAt).toISOString(),
        ...(task.detail
          ? {
              message: {
                messageId: `status_${task.id}`,
                role: "ROLE_AGENT",
                parts: [{ text: task.detail }],
              },
            }
          : {}),
      },
      ...(task.text
        ? {
            artifacts: [
              {
                artifactId: `artifact_${task.id}`,
                name: "reply",
                parts: [{ text: task.text }],
              },
            ],
          }
        : {}),
      history: [],
      metadata: { "amble.hop": Math.min(task.hop + 1, MAX_HOP) },
    };
  }

  function track(work: Promise<void>): void {
    pending.add(work);
    void work.finally(() => pending.delete(work));
  }

  async function runTask(task: Task, peer: A2APeerStatus, prompt: string) {
    const controller = new AbortController();
    aborts.add(controller);
    const timeout = setTimeout(() => controller.abort(), TASK_TIMEOUT_MS);
    (timeout as unknown as { unref?: () => void }).unref?.();
    const connection = {
      connectionId: `a2a:${peer.peerId}`,
      platform: "a2a",
      enabled: true,
      mode: (peer.projectId ? "project" : "chat") as "project" | "chat",
      projectId: peer.projectId,
      provider: deps.defaultProvider,
      allowedUserIds: [peer.peerId],
      allowedChannelIds: [] as string[],
      dmPolicy: "allowlist" as const,
      groupPolicy: "disabled" as const,
    };
    const message: ChannelInboundMessage = {
      eventId: task.messageId,
      // Internal cast; "a2a" is not part of the published channel.agent.* enum.
      platform: "a2a" as ChannelAgentPlatform,
      workspaceId: "",
      channelId: `a2a:${task.contextId}`,
      threadId: task.contextId,
      userId: peer.peerId,
      text: wrapUntrusted(prompt, `a2a:${peer.name}`),
      occurredAt: new Date(task.createdAt).toISOString(),
      chatKind: "dm",
    };
    const view = {
      ...connection,
      allowedChannelIds: [message.channelId],
    };
    try {
      if (!(await deps.execution.authorize(view, message))) throw new Error("A2A_SCOPE_DENIED");
      const conversation = await deps.execution.create(
        view,
        message,
        `a2a:${peer.peerId}:${task.contextId}`,
        controller.signal,
      );
      const result = await deps.execution.run(
        view,
        message,
        conversation,
        controller.signal,
        () => undefined,
      );
      task.state = "TASK_STATE_COMPLETED";
      task.text = redactA2AOutput(result.text).trim();
      task.updatedAt = now();
    } catch {
      task.state = "TASK_STATE_FAILED";
      task.detail = "The task did not complete. Ask the owner to check this host.";
      task.updatedAt = now();
      deps.onDiagnostic?.("CHANNEL_GATEWAY_EXECUTION_FAILED");
    } finally {
      clearTimeout(timeout);
      aborts.delete(controller);
    }
  }

  async function dispatch(id: unknown, method: string, params: unknown, peer: A2APeerStatus) {
    switch (method) {
      case "SendMessage":
      case "message/send": {
        const input = params as Record<string, unknown>;
        const message = input?.message as Record<string, unknown> | undefined;
        if (!message || typeof message !== "object")
          return rpcError(id, -32602, "params.message is required");
        const messageId = typeof message.messageId === "string" ? message.messageId : "";
        if (!/^[A-Za-z0-9_.:-]{1,128}$/u.test(messageId))
          return rpcError(id, -32602, "params.message.messageId is required");
        const parts = Array.isArray(message.parts) ? message.parts : [];
        let text = "";
        for (const part of parts) {
          if (!part || typeof part !== "object") continue;
          const entry = part as Record<string, unknown>;
          if (typeof entry.text === "string") text += entry.text;
          else if (entry.data !== undefined) text += JSON.stringify(entry.data);
        }
        if (Buffer.byteLength(text, "utf8") > MAX_TEXT_BYTES)
          return rpcError(id, -32602, "Task text is too large");
        const taskId = typeof message.taskId === "string" ? message.taskId : "";
        if (taskId) {
          const existing = tasks.get(taskId);
          if (!existing || existing.peerId !== peer.peerId)
            return rpcError(id, -32001, "Task not found");
          return rpcError(id, -32004, "Task continuation is not supported");
        }
        const contextId =
          typeof message.contextId === "string" &&
          /^[A-Za-z0-9_.:-]{1,128}$/u.test(message.contextId)
            ? message.contextId
            : `ctx_${randomUUID()}`;
        const duplicate = [...tasks.values()].find(
          (task) => task.peerId === peer.peerId && task.messageId === messageId,
        );
        if (duplicate) return rpcResult(id, { task: taskJson(duplicate) });
        const metadata = (message.metadata ?? {}) as Record<string, unknown>;
        const hop = typeof metadata["amble.hop"] === "number" ? metadata["amble.hop"] : 0;
        const task: Task = {
          id: `task_${randomUUID()}`,
          contextId,
          peerId: peer.peerId,
          messageId,
          state: "TASK_STATE_SUBMITTED",
          createdAt: now(),
          updatedAt: now(),
          hop: hop + 1,
        };
        tasks.set(task.id, task);
        prune();
        if (hop >= MAX_HOP) {
          task.state = "TASK_STATE_REJECTED";
          task.detail = "This task reached Amble after too many hops between agents.";
          task.updatedAt = now();
          return rpcResult(id, { task: taskJson(task) });
        }
        if (text.trim().startsWith("/")) {
          // Peer text does not gain command authority from the protocol's ROLE_USER field.
          task.state = "TASK_STATE_REJECTED";
          task.detail = "A2A peers send tasks, not commands.";
          task.updatedAt = now();
          return rpcResult(id, { task: taskJson(task) });
        }
        const budget = peers.charge(peer.peerId);
        if (!budget.ok) {
          tasks.delete(task.id);
          return rpcError(
            id,
            -32000,
            budget.code === "minute"
              ? "CHANNEL_GATEWAY_A2A_RATE_LIMITED"
              : "CHANNEL_GATEWAY_A2A_DAILY_LIMIT",
          );
        }
        task.state = "TASK_STATE_WORKING";
        task.updatedAt = now();
        track(runTask(task, peer, text));
        return rpcResult(id, { task: taskJson(task) });
      }
      case "GetTask":
      case "tasks/get": {
        const input = params as Record<string, unknown>;
        const taskId = typeof input?.id === "string" ? input.id : "";
        const task = tasks.get(taskId);
        if (!task || task.peerId !== peer.peerId) return rpcError(id, -32001, "Task not found");
        if (task.state === "TASK_STATE_WORKING" && now() - task.createdAt > TASK_TIMEOUT_MS) {
          task.state = "TASK_STATE_FAILED";
          task.detail = "The task exceeded its time limit.";
          task.updatedAt = now();
        }
        return rpcResult(id, { task: taskJson(task) });
      }
      case "CancelTask":
      case "tasks/cancel":
        return rpcError(id, -32004, "Tasks cannot be canceled");
      case "CreateTaskPushNotificationConfig":
      case "GetTaskPushNotificationConfig":
      case "ListTaskPushNotificationConfigs":
      case "DeleteTaskPushNotificationConfig":
        return rpcError(id, -32003, "Push notifications are not supported");
      case "SendStreamingMessage":
      case "SubscribeToTask":
      case "ListTasks":
      case "GetExtendedAgentCard":
        return rpcError(id, -32004, "Not supported");
      default:
        return rpcError(id, -32601, "Method not found");
    }
  }

  const service: A2AService = {
    async start() {
      if (started) return;
      started = true;
      await mkdir(deps.directory, { recursive: true, mode: 0o700 });
      try {
        if ((await stat(settingsFile)).size <= 1_048_576)
          settings = Settings.parse(JSON.parse(await readFile(settingsFile, "utf8")));
      } catch {
        settings = { enabled: false };
      }
      await peers.load();
    },
    async dispose() {
      for (const controller of aborts) controller.abort();
      aborts.clear();
      await service.drain();
    },
    async drain() {
      await Promise.allSettled([...pending]);
    },
    status() {
      return {
        enabled: settings.enabled,
        ...(settings.publicWebhookUrl ? { publicWebhookUrl: settings.publicWebhookUrl } : {}),
        routePath: deps.routePath,
        peers: peers.list(),
      };
    },
    async configure(input, admission) {
      admission.assertCurrent();
      if (input.enabled && !input.publicWebhookUrl)
        throw new Error("Public HTTPS address: peers need the address of this host's A2A route.");
      settings = Settings.parse({
        enabled: input.enabled,
        ...(input.publicWebhookUrl ? { publicWebhookUrl: input.publicWebhookUrl } : {}),
      });
      persist();
      return { enabled: settings.enabled };
    },
    async createPeer(input, admission) {
      admission.assertCurrent();
      if (!settings.publicWebhookUrl)
        throw new Error("Public HTTPS address: set this host's A2A address before adding a peer.");
      if (input.projectId && input.projectId.length > 512)
        throw new Error("Project: choose a project on this computer.");
      const created = peers.create(input);
      if ("error" in created)
        throw new Error(
          created.error === "full"
            ? "This host already has the maximum number of peers."
            : "Use a different peer name.",
        );
      if (!settings.enabled) {
        settings = { ...settings, enabled: true };
        persist();
      }
      return created;
    },
    async removePeer(peerId, admission) {
      admission.assertCurrent();
      peers.remove(peerId);
      for (const [id, task] of tasks) if (task.peerId === peerId) tasks.delete(id);
    },
    async handleCard(): Promise<A2AResponse> {
      if (!settings.enabled) return { status: 404, body: "", contentType: "text/plain" };
      const enabled = peers.list().filter((peer) => peer.enabled);
      const skills = [
        ...(enabled.length
          ? [
              {
                id: "general-chat",
                name: "General chat",
                description:
                  "A tool-free conversation with this host's Bot. No project files are visible.",
                tags: ["chat"],
                inputModes: ["text/plain"],
                outputModes: ["text/plain"],
              },
            ]
          : []),
        ...(enabled.some((peer) => peer.projectId)
          ? [
              {
                id: "project-work",
                name: "Project work",
                description: "Work inside a project this host's owner granted to the calling peer.",
                tags: ["project"],
                inputModes: ["text/plain"],
                outputModes: ["text/plain"],
              },
            ]
          : []),
      ];
      const card = {
        protocolVersion: "1.0",
        name: "Amble",
        description: "An Amble host answering tasks from owner-approved agent peers.",
        url: settings.publicWebhookUrl ?? "",
        preferredTransport: "JSONRPC",
        capabilities: {
          streaming: false,
          pushNotifications: false,
          stateTransitionHistory: false,
        },
        defaultInputModes: ["text/plain"],
        defaultOutputModes: ["text/plain"],
        skills,
        securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
        security: [{ bearer: [] }],
      };
      return {
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(card),
      };
    },
    async handleRpc(request) {
      if (!settings.enabled) return { status: 404, body: "", contentType: "text/plain" };
      if (Buffer.byteLength(request.body, "utf8") > MAX_BODY_BYTES)
        return { status: 413, body: "", contentType: "text/plain" };
      const authorization = request.headers.get("authorization") ?? "";
      const token = authorization.toLowerCase().startsWith("bearer ")
        ? authorization.slice(7).trim()
        : "";
      const peer = peers.verify(token);
      if (!peer) return { status: 401, body: "", contentType: "text/plain" };
      let payload: unknown;
      try {
        payload = JSON.parse(request.body);
      } catch {
        return rpcError(null, -32700, "Parse error");
      }
      if (!payload || typeof payload !== "object" || Array.isArray(payload))
        return rpcError(null, -32600, "Invalid Request");
      const body = payload as Record<string, unknown>;
      const id = body.id;
      if (body.jsonrpc !== "2.0" || typeof body.method !== "string")
        return rpcError(id, -32600, "Invalid Request");
      return dispatch(id, body.method, body.params ?? {}, peer);
    },
  };
  return service;
}
