// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AgentAttentionNotificationPayload } from "@getpaseo/protocol/agent-attention-notification";
import { useSessionStore, type WorkspaceDescriptor } from "@/stores/session-store";
import { seedSessionWorkspaces } from "@/test/seed-session";
import { useNotificationPreferences } from "../preferences";
import {
  deliverAttentionNotification,
  disposeCompletionDigest,
  flushCompletionDigest,
  pendingCompletionDigestCount,
  startCompletionDigest,
} from "./delivery";

const sendOsNotification = vi.hoisted(() =>
  vi.fn(async (_payload: { title: string; body?: string; data?: Record<string, unknown> }) => true),
);
const visibility = vi.hoisted(() => ({ active: true }));
const runtime = vi.hoisted(() => ({ online: new Set<string>(["host"]) }));
vi.mock("@/utils/os-notifications", () => ({ sendOsNotification }));
// The platform visibility observation is not the subject here; the focus rule is.
vi.mock("@/utils/app-visibility", () => ({ getIsAppActivelyVisible: () => visibility.active }));
// Host connectivity is observed, not produced, here: these cases set it directly.
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: (serverId: string) => ({
      serverId,
      connectionStatus: runtime.online.has(serverId) ? "online" : "offline",
    }),
  }),
  isHostRuntimeConnected: (snapshot: { connectionStatus: string } | null) =>
    snapshot?.connectionStatus === "online",
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("@/i18n/i18next", () => ({
  i18n: {
    t: (key: string, options?: Record<string, unknown>) => {
      if (key.endsWith("summary.title")) return `${String(options?.count)} completions`;
      if (key.endsWith("summary.truncated")) return "Earlier completions are not shown.";
      return `+${String(options?.count)} more`;
    },
  },
}));

const SERVER_ID = "host";
function seedWorkspace(id: string, title: string): WorkspaceDescriptor {
  return {
    id,
    projectId: "project",
    projectDisplayName: title,
    projectRootPath: "/repo",
    workspaceDirectory: "/repo",
    projectKind: "git",
    workspaceKind: "local_checkout",
    name: title,
    title,
    status: "done",
    statusEnteredAt: null,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
  };
}

function finished(agentId: string, workspaceId: string): AgentAttentionNotificationPayload {
  return {
    title: "Agent finished",
    body: `${agentId} is done`,
    data: { serverId: SERVER_ID, workspaceId, agentId, reason: "finished" },
  };
}

beforeEach(async () => {
  await vi.waitFor(() => expect(useNotificationPreferences.persist.hasHydrated()).toBe(true));
  useNotificationPreferences.setState({
    mode: "all",
    workspaceMutes: {},
    agentMutes: {},
    completionDigest: { enabled: false, intervalMinutes: 5 },
  });
  sendOsNotification.mockClear();
  vi.useFakeTimers();
  vi.setSystemTime(1_000);
  runtime.online = new Set([SERVER_ID]);
  visibility.active = true;
  useSessionStore.getState().initializeSession(SERVER_ID, null as never);
  // One publish, so both workspaces exist for the summary to name.
  seedSessionWorkspaces(
    SERVER_ID,
    new Map([
      ["w1", seedWorkspace("w1", "Amble")],
      ["w2", seedWorkspace("w2", "Docs")],
      ["w3", seedWorkspace("w3", "Infra")],
    ]),
  );
  useSessionStore.getState().setFocusedAgentId(SERVER_ID, null);
});

afterEach(() => {
  disposeCompletionDigest();
  flushCompletionDigest();
  sendOsNotification.mockClear();
  vi.useRealTimers();
});

test("with the digest off a finished turn still notifies immediately", () => {
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
  expect(sendOsNotification).toHaveBeenCalledWith({
    title: "Agent finished",
    body: "a1 is done",
    data: { serverId: SERVER_ID, workspaceId: "w1", agentId: "a1", reason: "finished" },
  });
  expect(pendingCompletionDigestCount()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

test("an opted-in device waits for the interval and then sends one summary", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  deliverAttentionNotification({ reason: "finished", payload: finished("a2", "w2") });

  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(2);
  expect(vi.getTimerCount()).toBe(1);

  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
  expect(sendOsNotification).toHaveBeenCalledWith({
    title: "2 completions",
    body: "Amble · Docs",
    data: { serverId: SERVER_ID, workspaceId: "w2", agentId: "a2", reason: "finished" },
  });
  expect(pendingCompletionDigestCount()).toBe(0);
  // The queue owns no timer once it has nothing to send.
  expect(vi.getTimerCount()).toBe(0);
});

test("a permission request and a failure are never queued behind the digest", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });

  deliverAttentionNotification({
    reason: "permission",
    payload: {
      title: "Agent needs permission",
      body: "Permission requested.",
      data: { serverId: SERVER_ID, workspaceId: "w1", agentId: "a1", reason: "permission" },
    },
  });
  deliverAttentionNotification({
    reason: "error",
    payload: {
      title: "Agent needs attention",
      body: "Encountered an error.",
      data: { serverId: SERVER_ID, workspaceId: "w1", agentId: "a1", reason: "error" },
    },
  });

  expect(sendOsNotification.mock.calls.map(([payload]) => payload.title)).toEqual([
    "Agent needs permission",
    "Agent needs attention",
  ]);
  expect(pendingCompletionDigestCount()).toBe(1);
});

test("a workspace muted after queueing is dropped instead of announced", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  deliverAttentionNotification({ reason: "finished", payload: finished("a2", "w2") });
  deliverAttentionNotification({ reason: "finished", payload: finished("a3", "w3") });
  useNotificationPreferences.getState().muteWorkspace(SERVER_ID, "w1", null);

  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
  expect(sendOsNotification).toHaveBeenCalledWith({
    title: "2 completions",
    body: "Docs · Infra",
    data: { serverId: SERVER_ID, workspaceId: "w3", agentId: "a3", reason: "finished" },
  });
});

test("a completion muted before it arrives is left to the ordinary mute check", () => {
  useNotificationPreferences.getState().muteWorkspace(SERVER_ID, "w1", null);
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });

  // Nothing is held for a muted workspace, and no digest timer is started; the
  // shared delivery path still owns deciding that the notice itself is muted.
  expect(pendingCompletionDigestCount()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
});

test("an agent muted before or after queueing is not announced", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  useNotificationPreferences.getState().muteAgent(SERVER_ID, "a1", null);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  deliverAttentionNotification({ reason: "error", payload: finished("a1", "w1") });
  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(0);

  deliverAttentionNotification({ reason: "finished", payload: finished("a2", "w2") });
  useNotificationPreferences.getState().muteAgent(SERVER_ID, "a2", null);
  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(0);
});

test("an agent muted after queueing is dropped while other completions still summarize", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  deliverAttentionNotification({ reason: "finished", payload: finished("a2", "w2") });
  useNotificationPreferences.getState().muteAgent(SERVER_ID, "a1", null);
  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
  expect(sendOsNotification).toHaveBeenCalledWith({
    title: "Agent finished",
    body: "a2 is done",
    data: { serverId: SERVER_ID, workspaceId: "w2", agentId: "a2", reason: "finished" },
  });
});

test("a conversation focused while the digest waits is not announced again", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  useSessionStore.getState().setFocusedAgentId(SERVER_ID, "a1");

  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(0);
});

test("turning the digest off drains what was waiting", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  startCompletionDigest();
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });

  useNotificationPreferences.getState().setCompletionDigestEnabled(false);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
  expect(sendOsNotification).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Agent finished",
      data: expect.objectContaining({ agentId: "a1" }),
    }),
  );
  expect(vi.getTimerCount()).toBe(0);
});

test("narrowing to My prompts only discards notices admitted under the wider mode", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  startCompletionDigest();
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  deliverAttentionNotification({ reason: "finished", payload: finished("a2", "w2") });
  expect(pendingCompletionDigestCount()).toBe(2);

  // Prompt provenance never reaches this device, so a queued notice cannot be
  // re-checked against the narrower mode.
  useNotificationPreferences.getState().setMode("mine");
  expect(pendingCompletionDigestCount()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);

  vi.advanceTimersByTime(30 * 60_000);
  expect(sendOsNotification).not.toHaveBeenCalled();
});

test("widening from My prompts only keeps what is already queued", () => {
  useNotificationPreferences.setState({ mode: "mine" });
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  startCompletionDigest();
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });

  useNotificationPreferences.getState().setMode("all");
  expect(pendingCompletionDigestCount()).toBe(1);
  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
});

test("turning all activity alerts off discards the queue without announcing it", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  startCompletionDigest();
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });

  useNotificationPreferences.getState().setMode("off");
  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);

  // A notice that arrives while alerts are off is not queued or announced here.
  deliverAttentionNotification({ reason: "permission", payload: finished("a2", "w2") });
  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(0);
});

test("a flush with alerts off announces nothing even with no mounted owner", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  // No startCompletionDigest here: nothing is watching the preference store, so
  // only the check inside the flush itself can keep a queued notice quiet.
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  deliverAttentionNotification({ reason: "finished", payload: finished("a2", "w2") });
  useNotificationPreferences.getState().setMode("off");

  flushCompletionDigest();
  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(0);
});

test("completions the capacity bound discarded are reported, never counted", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  // 52 completions into a 50-deep queue: two are gone before the flush, and
  // nothing is known about them to re-check at send time.
  for (let index = 0; index < 52; index += 1) {
    deliverAttentionNotification({ reason: "finished", payload: finished(`a${index}`, "w1") });
  }
  expect(pendingCompletionDigestCount()).toBe(50);

  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
  const [payload] = sendOsNotification.mock.calls[0]!;
  expect(payload.title).toBe("50 completions");
  expect(payload.body).toBe("Amble · Earlier completions are not shown.");
});

test("a changed cadence restarts the wait for what is already queued", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  startCompletionDigest();
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });

  vi.advanceTimersByTime(4 * 60_000);
  useNotificationPreferences.getState().setCompletionDigestIntervalMinutes(30);

  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).not.toHaveBeenCalled();
  vi.advanceTimersByTime(25 * 60_000);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
});

test("the last owner disposing sends the queue and clears the timer", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  startCompletionDigest();
  startCompletionDigest();
  disposeCompletionDigest();
  // One owner is still mounted, so the wait continues.
  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(1);

  disposeCompletionDigest();
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);

  // Nothing is queued any more, so no preference change reschedules a flush.
  useNotificationPreferences.getState().setCompletionDigestIntervalMinutes(5);
  expect(vi.getTimerCount()).toBe(0);
});

test("disposing with alerts off and revoked scope announces nothing", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  // Both the mode and the scope the notice described change before teardown.
  useNotificationPreferences.getState().setMode("off");
  seedSessionWorkspaces(SERVER_ID, new Map());
  startCompletionDigest();

  disposeCompletionDigest();
  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

test("a notice without workspace identity is never attributed to a workspace", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({
    reason: "finished",
    payload: {
      title: "Agent finished",
      body: "done",
      data: { serverId: SERVER_ID, agentId: "a1", reason: "finished" },
    },
  });

  expect(pendingCompletionDigestCount()).toBe(0);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
  expect(sendOsNotification).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Agent finished" }),
  );
});

test("a computer that went offline before the flush is not announced", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  deliverAttentionNotification({ reason: "finished", payload: finished("a2", "w2") });
  runtime.online = new Set();

  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).not.toHaveBeenCalled();
  expect(pendingCompletionDigestCount()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

test("a workspace the host stopped publishing is dropped instead of announced", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  deliverAttentionNotification({ reason: "finished", payload: finished("a2", "w2") });
  // The host stops publishing w2: access was revoked or the project is gone.
  seedSessionWorkspaces(SERVER_ID, new Map([["w1", seedWorkspace("w1", "Amble")]]));

  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).toHaveBeenCalledTimes(1);
  expect(sendOsNotification).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Agent finished",
      data: expect.objectContaining({ agentId: "a1", workspaceId: "w1" }),
    }),
  );
});

test("a host this device no longer tracks drops the whole summary", () => {
  useNotificationPreferences.getState().setCompletionDigestEnabled(true);
  deliverAttentionNotification({ reason: "finished", payload: finished("a1", "w1") });
  useSessionStore.setState({ sessions: {} });

  vi.advanceTimersByTime(5 * 60_000);
  expect(sendOsNotification).not.toHaveBeenCalled();
});
