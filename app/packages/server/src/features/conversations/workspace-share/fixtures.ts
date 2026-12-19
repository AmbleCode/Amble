// Test fixture: a real share service and record over a temporary folder, with a controllable host.
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  parseWorkspaceShareLink,
  type WorkspaceShareHostFrame,
} from "@getpaseo/protocol/workspace-share";
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import {
  createWorkspaceShareService,
  type SharedAgentView,
  type SharedHistory,
  type TimelineUpdate,
  type WorkspaceShareHost,
} from "./service.js";
import { createShareStore } from "./store.js";

export const AGENT = "agent-shared";
export const WORKSPACE = "workspace-1";

type Frame = WorkspaceShareHostFrame;
type FrameOf<T extends Frame["type"]> = Extract<Frame, { type: `${T}` }>;

/** A guest's connection that records what it is sent. */
export function guestPort() {
  const frames: Frame[] = [];
  const codes: string[] = [];
  return {
    frames,
    codes,
    send: (frame: Frame) => void frames.push(frame),
    closed: (code: string) => void codes.push(code),
    of<T extends Frame["type"]>(type: T): FrameOf<T>[] {
      return frames.filter((frame) => frame.type === type) as FrameOf<T>[];
    },
    /** Every chat row the guest was sent, in the history or live. */
    items(): GuestItem[] {
      return frames.flatMap((frame) => {
        if (frame.type === "amble.workspace-share.item") return [frame.item];
        if (
          frame.type === "amble.workspace-share.snapshot" ||
          frame.type === "amble.workspace-share.snapshot_more"
        )
          return frame.items;
        return [];
      });
    },
  };
}

export async function shareFixture() {
  const base = await realpath(await mkdtemp(path.join(tmpdir(), "share-service-")));
  const clock = { now: 1_000_000 };
  const agents = new Map<string, SharedAgentView>();
  const view = (agentId: string): SharedAgentView => ({
    agentId,
    title: "Login fix",
    workspaceId: WORKSPACE,
    archived: false,
    hasParent: false,
    managed: false,
    busy: false,
    pendingPermissions: 0,
    failed: false,
    mode: "Always Ask",
  });
  agents.set(AGENT, view(AGENT));
  const workspace = { id: WORKSPACE, label: "My app", archived: false };
  const state = {
    workspace: workspace as typeof workspace | null,
    history: { items: [], through: null } as SharedHistory,
    turns: [] as Array<{ agentId: string; prompt: string; clientMessageId: string }>,
    stopped: [] as Array<{ clientMessageId: string; steered: boolean }>,
    marked: [] as string[],
    paid: true,
    routes: {
      relay: {
        serverId: "host-1",
        daemonPublicKeyB64: "a".repeat(43) + "=",
        relayEndpoint: "relay.example:443",
        relayUseTls: true,
      },
    } as ReturnType<WorkspaceShareHost["routes"]>,
    /** Finishes the oldest turn still running. */
    finishTurn: () => {},
  };
  const running: Array<() => void> = [];
  state.finishTurn = () => running.shift()?.();
  const agentListeners = new Set<(agentId: string) => void>();
  const workspaceListeners = new Set<() => void>();
  const labelListeners = new Set<(agentId: string, labels: Record<string, string>) => void>();
  const timelineListeners = new Set<{
    wanted: (agentId: string) => boolean;
    listener: (agentId: string, update: TimelineUpdate) => void;
  }>();
  const host: WorkspaceShareHost = {
    paid: () => state.paid,
    computerName: () => "Studio Mac",
    workspace: async (id) => (state.workspace?.id === id ? { ...state.workspace } : null),
    agent: async (id) => {
      const found = agents.get(id);
      return found ? { ...found } : null;
    },
    history: async () => state.history,
    send: async (agentId, prompt, clientMessageId, admit) => {
      const steered = agents.get(agentId)?.busy === true;
      await admit();
      state.turns.push({ agentId, prompt, clientMessageId });
      return { done: new Promise<void>((resolve) => running.push(resolve)), steered };
    },
    stop: async (_agentId, clientMessageId, steered) => {
      state.stopped.push({ clientMessageId, steered });
    },
    markPendingPermissions: (agentId) => {
      state.marked.push(agentId);
    },
    onTimeline: (wanted, listener) => {
      const entry = { wanted, listener };
      timelineListeners.add(entry);
      return () => timelineListeners.delete(entry);
    },
    onAgentChange: (listener) => {
      agentListeners.add(listener);
      return () => agentListeners.delete(listener);
    },
    onWorkspaceChange: (listener) => {
      workspaceListeners.add(listener);
      return () => workspaceListeners.delete(listener);
    },
    onChatLabels: (listener) => {
      labelListeners.add(listener);
      return () => labelListeners.delete(listener);
    },
    routes: () => state.routes,
  };
  const directory = path.join(base, "record");
  const warnings: object[] = [];
  const build = () =>
    createWorkspaceShareService({
      store: createShareStore(directory),
      host,
      logger: { warn: (fields) => warnings.push(fields) },
      now: () => clock.now,
    });
  let service = build();

  async function invite(agentId = AGENT) {
    const created = await service.create(agentId, true);
    return { ...created, parsed: parseWorkspaceShareLink(created.invitation) };
  }

  /** Joins a link and waits for the history to arrive. */
  async function enter(link: { shareId: string; secret: string }, name?: string) {
    const port = guestPort();
    const guest = await service.join({ shareId: link.shareId, secret: link.secret, name }, port);
    guest.start();
    await settled(() => port.of("amble.workspace-share.snapshot").length > 0);
    return { guest, port };
  }

  /** A new link with one guest on it. */
  async function join(name?: string) {
    const invitation = await invite();
    return { ...invitation, ...(await enter(invitation.parsed, name)) };
  }

  return {
    base,
    directory,
    clock,
    agents,
    view,
    state,
    host,
    warnings,
    get service() {
      return service;
    },
    /** As after a computer restart: a new service over the same saved record. */
    reload() {
      service.close();
      service = build();
      return service;
    },
    invite,
    enter,
    join,
    /** A row appeared in a chat. */
    row(update: TimelineUpdate, agentId = AGENT) {
      for (const { wanted, listener } of timelineListeners)
        if (wanted(agentId)) listener(agentId, update);
    },
    changed(agentId = AGENT) {
      for (const listener of agentListeners) listener(agentId);
    },
    /** A client saved labels, as it does when a chat tab is closed or reopened. */
    labels(labels: Record<string, string>, agentId = AGENT) {
      for (const listener of labelListeners) listener(agentId, labels);
    },
    workspaceChanged() {
      for (const listener of workspaceListeners) listener();
    },
    async dispose() {
      service.close();
      await rm(base, { recursive: true, force: true });
    },
  };
}

/** Waits, briefly, for something the service does on its own. */
export async function settled(check: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 400 && !check(); attempt += 1)
    await new Promise((resolve) => setTimeout(resolve, 5));
  if (!check()) throw new Error("It did not happen");
}

export type ShareFixture = Awaited<ReturnType<typeof shareFixture>>;
