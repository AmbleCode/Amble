import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";

import { AgentOwnerSchema } from "../../../server/agent/agent-owner.js";
import type { HarnessChatMessage } from "../../../server/agent/providers/remote/harness/vendor-client.js";

const MAX_CONTEXT_BYTES = 2 * 1024 * 1024;
/** Existing persistence-handle field; no transcript or authority is encoded here. */
// COMPAT(ambleWireNames): saved agent records written before the rename hold `amble-remote-context-v1`;
// v0.2.0 writes and resumes only `amble-remote-context-v1`, which stays the written spelling. Both are
// accepted when resuming; remove the old one after 2027-05-16 (ADR-0145 addendum).
export const REMOTE_CONTEXT_HANDLE_KIND = "amble-remote-context-v1";
export const REMOTE_CONTEXT_HANDLE_KINDS: readonly string[] = [
  REMOTE_CONTEXT_HANDLE_KIND,
  "amble-remote-context-v1",
];
const MAX_MESSAGES = 240;
const ToolCallSchema = z
  .object({
    id: z.string().min(1).max(500),
    vendorId: z.string().min(1).max(500).optional(),
    name: z.string().min(1).max(500),
    arguments: z.string().max(131_072),
  })
  .strict();
const MessageSchema = z
  .object({
    role: z.enum(["user", "assistant", "tool"]),
    content: z.string().max(131_072),
    toolCalls: z.array(ToolCallSchema).max(32).optional(),
    toolCallId: z.string().min(1).max(500).optional(),
    vendorToolCallId: z.string().min(1).max(500).optional(),
    reasoning: z.string().max(131_072).optional(),
    reasoningDetails: z.array(z.record(z.string(), z.unknown())).max(256).optional(),
  })
  .strict()
  .refine(
    (message) =>
      Buffer.byteLength(
        JSON.stringify({
          reasoning: message.reasoning,
          reasoning_details: message.reasoningDetails,
        }),
        "utf8",
      ) <=
      256 * 1024,
  );
const ToolReplaySchema = z
  .object({
    type: z.literal("tool_call"),
    callId: z.string().min(1).max(500),
    name: z.string().min(1).max(500),
    status: z.enum(["completed", "failed", "canceled"]),
    error: z.string().max(4096).nullable(),
    content: z.string().max(131_072),
  })
  .strict();
const ReplayItemSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("user_message"), text: z.string().max(131_072) }).strict(),
  z.object({ type: z.literal("assistant_message"), text: z.string().max(131_072) }).strict(),
  z.object({ type: z.literal("reasoning"), text: z.string().max(131_072) }).strict(),
  ToolReplaySchema,
  z
    .object({
      type: z.literal("notification"),
      level: z.literal("warning"),
      message: z.string().max(4096),
    })
    .strict(),
]);
const PendingCallSchema = z
  .object({
    callId: z.string().min(1).max(500),
    name: z.string().min(1).max(500),
  })
  .strict();
const IdentitySchema = z
  .object({
    agentId: z.string().min(1).max(128),
    provider: z.string().min(1).max(500),
    cwd: z.string().min(1).max(4096),
    workspaceId: z.string().min(1).max(500),
    owner: AgentOwnerSchema.nullable(),
  })
  .strict();
const InterruptedSchema = z
  .object({ prompt: z.string().max(131_072), toolMayHaveRun: z.boolean() })
  .strict();
const StoredContextSchema = IdentitySchema.extend({
  version: z.literal(1),
  revision: z.number().int().nonnegative(),
  sessionId: z.string().uuid(),
  messages: z.array(MessageSchema).max(MAX_MESSAGES),
  timeline: z.array(ReplayItemSchema).max(480),
  pendingTimeline: z.array(ToolReplaySchema).max(32),
  pendingCall: PendingCallSchema.nullable(),
  pending: InterruptedSchema.nullable(),
  recovery: InterruptedSchema.nullable(),
}).strict();

export type RemoteContextIdentity = z.infer<typeof IdentitySchema>;
export type RemoteInterruptedTurn = z.infer<typeof InterruptedSchema>;
export type RemoteReplayItem = z.infer<typeof ReplayItemSchema>;
export type RemoteToolReplayItem = z.infer<typeof ToolReplaySchema>;
type StoredContext = z.infer<typeof StoredContextSchema>;

/** Caller-visible only as a generic failure code; file contents never enter an error. */
export class RemoteContextError extends Error {
  readonly code: "REMOTE_CONTEXT_UNAVAILABLE" | "REMOTE_CONTEXT_LIMIT_REACHED";
  constructor(code: "REMOTE_CONTEXT_UNAVAILABLE" | "REMOTE_CONTEXT_LIMIT_REACHED") {
    super(code);
    this.code = code;
  }
}

function validContext(value: unknown): StoredContext {
  const parsed = StoredContextSchema.safeParse(value);
  if (!parsed.success) throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
  return parsed.data;
}

function encodedContext(value: StoredContext): string {
  const parsed = validContext(value);
  const json = JSON.stringify(parsed);
  if (Buffer.byteLength(json, "utf8") > MAX_CONTEXT_BYTES)
    throw new RemoteContextError("REMOTE_CONTEXT_LIMIT_REACHED");
  return json;
}

async function writeAtomic(file: string, json: string): Promise<void> {
  const directory = path.dirname(file);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const temp = path.join(directory, `.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temp, json, { encoding: "utf8", flag: "wx", mode: 0o600 });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true }).catch(() => undefined);
  }
}

async function writeInitialExclusive(file: string, json: string): Promise<void> {
  const directory = path.dirname(file);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const temp = path.join(directory, `.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temp, json, { encoding: "utf8", flag: "wx", mode: 0o600 });
    // Linking a fully written private temporary file is exclusive and atomic.
    // A second create can never replace an existing conversation checkpoint.
    await fs.link(temp, file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    throw error;
  } finally {
    await fs.rm(temp, { force: true }).catch(() => undefined);
  }
}

async function readBounded(file: string): Promise<StoredContext> {
  let handle: Awaited<ReturnType<typeof fs.open>>;
  try {
    handle = await fs.open(file, "r");
  } catch {
    throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
  }
  try {
    if ((await handle.stat()).size > MAX_CONTEXT_BYTES)
      throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    const buffer = Buffer.alloc(MAX_CONTEXT_BYTES + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset > MAX_CONTEXT_BYTES) throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    try {
      return validContext(JSON.parse(buffer.toString("utf8", 0, offset)));
    } catch {
      throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    }
  } finally {
    await handle.close();
  }
}

export class RemoteContextSession {
  private writing = Promise.resolve();

  constructor(
    private state: StoredContext,
    private readonly commit: (
      expected: StoredContext,
      change: (state: StoredContext) => StoredContext,
    ) => Promise<StoredContext>,
  ) {}

  get sessionId(): string {
    return this.state.sessionId;
  }

  get messages(): HarnessChatMessage[] {
    return structuredClone(this.state.messages);
  }

  get interrupted(): RemoteInterruptedTurn | null {
    return structuredClone(this.state.pending ?? this.state.recovery);
  }

  get timeline(): RemoteReplayItem[] {
    return structuredClone(this.state.timeline);
  }

  private async update(change: (state: StoredContext) => StoredContext): Promise<void> {
    const write = this.writing.then(async () => {
      this.state = await this.commit(this.state, change);
      return undefined;
    });
    this.writing = write.catch(() => undefined);
    await write;
  }

  async beginTurn(prompt: string): Promise<void> {
    await this.update((state) => ({
      ...state,
      pending: { prompt, toolMayHaveRun: false },
      pendingTimeline: [],
      pendingCall: null,
    }));
  }

  async beforeTool(call: { callId: string; name: string }): Promise<void> {
    await this.update((state) => {
      if (!state.pending) throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
      return {
        ...state,
        pending: { ...state.pending, toolMayHaveRun: true },
        pendingCall: PendingCallSchema.parse(call),
      };
    });
  }

  async afterTool(item: RemoteToolReplayItem): Promise<void> {
    await this.update((state) => {
      if (
        !state.pending ||
        !state.pendingCall ||
        state.pendingCall.callId !== item.callId ||
        state.pendingCall.name !== item.name
      )
        throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
      return {
        ...state,
        pendingTimeline: [...state.pendingTimeline, ToolReplaySchema.parse(item)],
        pendingCall: null,
      };
    });
  }

  async completeTurn(messages: HarnessChatMessage[], timeline: RemoteReplayItem[]): Promise<void> {
    await this.update((state) => ({
      ...state,
      messages: messages.filter(
        (message): message is HarnessChatMessage & { role: "user" | "assistant" | "tool" } =>
          message.role !== "system",
      ),
      timeline: [...state.timeline, ...timeline],
      pending: null,
      pendingTimeline: [],
      pendingCall: null,
      recovery: null,
    }));
  }

  async failTurn(): Promise<void> {
    await this.update((state) => ({
      ...state,
      timeline: state.pending
        ? [
            ...state.timeline,
            { type: "user_message" as const, text: state.pending.prompt },
            ...state.pendingTimeline,
            ...(state.pendingCall
              ? [
                  {
                    type: "tool_call" as const,
                    ...state.pendingCall,
                    status: "canceled" as const,
                    error: null,
                    content: "Tool outcome was not confirmed.",
                  },
                ]
              : []),
            {
              type: "notification" as const,
              level: "warning" as const,
              message:
                "The previous turn did not finish. Inspect project state before trying again; tool effects may have occurred.",
            },
          ]
        : state.timeline,
      recovery: state.pending ?? state.recovery,
      pending: null,
      pendingTimeline: [],
      pendingCall: null,
    }));
  }
}

/** Private execution-host model context; the public agent record contains only its opaque ID. */
export class RemoteContextStore {
  private readonly directory: string;
  private readonly lanes = new Map<string, Promise<void>>();

  constructor(agentStoragePath: string) {
    this.directory = path.join(agentStoragePath, "remote-context");
  }

  private file(agentId: string): string {
    const id = IdentitySchema.shape.agentId.parse(agentId);
    const name = createHash("sha256").update(id).digest("hex");
    return path.join(this.directory, `${name}.context`);
  }

  private async exclusive<T>(agentId: string, action: () => Promise<T>): Promise<T> {
    const previous = this.lanes.get(agentId) ?? Promise.resolve();
    const result = previous.then(action);
    const lane = result.then(
      () => undefined,
      () => undefined,
    );
    this.lanes.set(agentId, lane);
    try {
      return await result;
    } finally {
      if (this.lanes.get(agentId) === lane) this.lanes.delete(agentId);
    }
  }

  private session(identity: RemoteContextIdentity, state: StoredContext): RemoteContextSession {
    const file = this.file(identity.agentId);
    return new RemoteContextSession(state, (expected, change) =>
      this.exclusive(identity.agentId, async () => {
        const current = await readBounded(file);
        if (
          !sameIdentity(current, identity) ||
          current.sessionId !== expected.sessionId ||
          current.revision !== expected.revision
        )
          throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
        const next = { ...change(current), revision: current.revision + 1 };
        await writeAtomic(file, encodedContext(next));
        return next;
      }),
    );
  }

  async create(identity: RemoteContextIdentity): Promise<RemoteContextSession> {
    const parsed = IdentitySchema.parse(identity);
    const state: StoredContext = {
      ...parsed,
      version: 1,
      revision: 0,
      sessionId: randomUUID(),
      messages: [],
      timeline: [],
      pendingTimeline: [],
      pendingCall: null,
      pending: null,
      recovery: null,
    };
    await this.exclusive(parsed.agentId, () =>
      writeInitialExclusive(this.file(parsed.agentId), encodedContext(state)),
    );
    return this.session(parsed, state);
  }

  async open(identity: RemoteContextIdentity, sessionId: string): Promise<RemoteContextSession> {
    const expected = IdentitySchema.parse(identity);
    const state = await this.exclusive(expected.agentId, () =>
      readBounded(this.file(expected.agentId)),
    );
    if (state.sessionId !== sessionId || !sameIdentity(state, expected))
      throw new RemoteContextError("REMOTE_CONTEXT_UNAVAILABLE");
    const session = this.session(expected, state);
    if (state.pending) await session.failTurn();
    return session;
  }

  async delete(agentId: string): Promise<void> {
    await this.exclusive(agentId, () => fs.rm(this.file(agentId), { force: true }));
  }
}

function sameIdentity(state: StoredContext, expected: RemoteContextIdentity): boolean {
  return (
    state.agentId === expected.agentId &&
    state.provider === expected.provider &&
    state.cwd === expected.cwd &&
    state.workspaceId === expected.workspaceId &&
    JSON.stringify(state.owner) === JSON.stringify(expected.owner)
  );
}
