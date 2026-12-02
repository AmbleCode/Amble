import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  type SlackAgentConnectionStatus,
  type SlackPromptAppStatus,
} from "@getpaseo/protocol/slack-agent";
import { ensurePrivateFileAsync, writePrivateFileAtomic } from "../../../server/private-files.js";
import type { ChannelPromptBroker, ChannelPromptSurface } from "../channel-prompts/index.js";
import { SlackSocketPrompts } from "../../../integrations/slack/socket-prompts.js";
import type { SlackInboundJob } from "./types.js";

/**
 * The owner's own Slack app (bot token xoxb-, app-level token xapp-) used only to show the
 * one-time-code form and approval buttons in the chat, over Socket Mode on this host (ADR-0195,
 * ADR-0197). Tokens are write-only: stored in a private file, never returned, never logged
 * (diagnostics are fixed codes), and the socket closes with the connection or the host.
 */
export const SLACK_PROMPT_APP_CODES = {
  invalid: "SLACK_PROMPT_APP_INVALID",
  storeFailed: "SLACK_PROMPT_APP_STORE_FAILED",
  startFailed: "SLACK_PROMPT_APP_START_FAILED",
} as const;

const MAX_BYTES = 256 * 1024;
// Same shapes as the wire schemas in packages/protocol/src/slack-agent.ts.
const SlackPromptAppBotTokenSchema = z
  .string()
  .min(10)
  .max(256)
  .regex(/^xoxb-[A-Za-z0-9-]+$/);
const SlackPromptAppTokenSchema = z
  .string()
  .min(10)
  .max(512)
  .regex(/^xapp-[A-Za-z0-9-]+$/);
const AppTokens = z
  .object({ botToken: SlackPromptAppBotTokenSchema, appToken: SlackPromptAppTokenSchema })
  .strict();
const Stored = z
  .object({
    version: z.literal(1),
    apps: z.record(z.string().max(160), AppTokens).refine((v) => Object.keys(v).length <= 100),
  })
  .strict();
type StoredApps = z.infer<typeof Stored>;
type PromptSocket = Pick<SlackSocketPrompts, "start" | "stop" | "createSurface">;

export interface SlackPromptAppsOptions {
  directory: string;
  broker: ChannelPromptBroker;
  /** Current connections, so the owner id and channel allow-list are read live. */
  connections: () => Promise<readonly SlackAgentConnectionStatus[]>;
  onDiagnostic?: (code: string) => void;
  /** Injection point for tests. */
  createSocket?: (options: {
    botToken: string;
    appToken: string;
    ownerUserId: string;
    teamId: string;
    allowedChannelIds: readonly string[];
  }) => PromptSocket;
}

export function createSlackPromptApps(options: SlackPromptAppsOptions) {
  const file = path.join(options.directory, "prompt-apps.json");
  const sockets = new Map<string, PromptSocket>();
  const connected = new Set<string>();
  let disposed = false;
  let tail: Promise<unknown> = Promise.resolve();

  const report = (code: string) => {
    try {
      options.onDiagnostic?.(code);
    } catch {
      // A diagnostic sink never breaks prompts.
    }
  };
  async function load(): Promise<StoredApps> {
    try {
      if ((await stat(file)).size > MAX_BYTES) throw new Error(SLACK_PROMPT_APP_CODES.storeFailed);
      await ensurePrivateFileAsync(file);
      return Stored.parse(JSON.parse(await readFile(file, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, apps: {} };
      report(SLACK_PROMPT_APP_CODES.storeFailed);
      throw new Error(SLACK_PROMPT_APP_CODES.storeFailed, { cause: error });
    }
  }
  async function save(state: StoredApps) {
    try {
      await writePrivateFileAtomic(file, JSON.stringify(Stored.parse(state)));
    } catch (error) {
      report(SLACK_PROMPT_APP_CODES.storeFailed);
      throw new Error(SLACK_PROMPT_APP_CODES.storeFailed, { cause: error });
    }
  }
  function serialized<T>(operation: () => Promise<T>): Promise<T> {
    const next = tail.then(operation);
    tail = next.catch(() => undefined);
    return next;
  }
  function closeSocket(connectionId: string) {
    sockets.get(connectionId)?.stop();
    sockets.delete(connectionId);
    connected.delete(connectionId);
  }
  async function open(connectionId: string, app: z.infer<typeof AppTokens>) {
    closeSocket(connectionId);
    const connection = (await options.connections()).find((c) => c.connectionId === connectionId);
    if (disposed || !connection || !connection.enabled) return;
    const socketOptions = {
      botToken: app.botToken,
      appToken: app.appToken,
      ownerUserId: connection.userId,
      teamId: connection.teamId,
      allowedChannelIds: connection.channels.map((c) => c.channelId),
    };
    const socket =
      options.createSocket?.(socketOptions) ??
      new SlackSocketPrompts({ ...socketOptions, prompts: options.broker, onDiagnostic: report });
    sockets.set(connectionId, socket);
    try {
      await socket.start();
      connected.add(connectionId);
    } catch {
      // The socket retries by itself; the transport already reported its own code.
      report(SLACK_PROMPT_APP_CODES.startFailed);
    }
  }

  return {
    /** Stores (or with `null` removes) the owner's app for a connection and (re)opens its socket. */
    set(
      connectionId: string,
      app: { botToken: string; appToken: string } | null,
    ): Promise<SlackPromptAppStatus> {
      return serialized(async () => {
        if (disposed) throw new Error(SLACK_PROMPT_APP_CODES.invalid);
        const state = await load();
        if (app === null) {
          delete state.apps[connectionId];
          await save(state);
          closeSocket(connectionId);
          return { connectionId, configured: false, connected: false };
        }
        const parsed = AppTokens.safeParse(app);
        const known = (await options.connections()).some((c) => c.connectionId === connectionId);
        if (!parsed.success || !known) {
          report(SLACK_PROMPT_APP_CODES.invalid);
          throw new Error(SLACK_PROMPT_APP_CODES.invalid);
        }
        state.apps[connectionId] = parsed.data;
        await save(state);
        await open(connectionId, parsed.data);
        return { connectionId, configured: true, connected: connected.has(connectionId) };
      });
    },
    status(): Promise<SlackPromptAppStatus[]> {
      return serialized(async () => {
        const state = await load();
        return Object.keys(state.apps).map((connectionId) => ({
          connectionId,
          configured: true,
          connected: connected.has(connectionId),
        }));
      });
    },
    /** Opens a socket for every stored app whose connection still exists. */
    start(): Promise<void> {
      return serialized(async () => {
        if (disposed) return;
        let state: StoredApps;
        try {
          state = await load();
        } catch {
          return;
        }
        await Promise.all(
          Object.entries(state.apps).map(([connectionId, app]) => open(connectionId, app)),
        );
      });
    },
    /** Called when a connection is configured again: its owner or channels may have changed. */
    refresh(connectionId: string): Promise<void> {
      return serialized(async () => {
        let app: z.infer<typeof AppTokens> | undefined;
        try {
          app = (await load()).apps[connectionId];
        } catch {
          return;
        }
        if (app) await open(connectionId, app);
      });
    },
    /** Called when a connection is removed: delete its tokens and close its socket. */
    forget(connectionId: string): Promise<void> {
      return serialized(async () => {
        closeSocket(connectionId);
        try {
          const state = await load();
          if (state.apps[connectionId]) {
            delete state.apps[connectionId];
            await save(state);
          }
        } catch {
          // Already reported; the socket is closed regardless.
        }
      });
    },
    /** Surface for one chat turn, or undefined when this connection has no connected app. */
    surfaceFor(
      connection: { connectionId: string },
      job: Pick<SlackInboundJob, "channelId" | "threadTs">,
    ): ChannelPromptSurface | undefined {
      if (!connected.has(connection.connectionId)) return undefined;
      return sockets
        .get(connection.connectionId)
        ?.createSurface({ channelId: job.channelId, threadTs: job.threadTs });
    },
    dispose(): void {
      disposed = true;
      for (const id of sockets.keys()) closeSocket(id);
    },
  };
}
export type SlackPromptApps = ReturnType<typeof createSlackPromptApps>;
