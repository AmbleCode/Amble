import { describe, expect, it, vi } from "vitest";
import { createChatUnloadWork } from "./chat-unload-work.js";

const agent = { id: "a1", workspaceId: "w1", cwd: "/work" };
const schedules = { captureIdleRuntimeGuard: vi.fn(async () => () => false) };

describe("createChatUnloadWork", () => {
  it("does not retain a chat only because it has no workspace", () => {
    const terminals = { hasLiveTerminalsForWorkspace: vi.fn(() => false) };
    const work = createChatUnloadWork({ terminals, schedules });
    expect(work.hasWork({ id: "a1", cwd: "/work" })).toBe(false);
    // The terminal owner matches a workspace-less terminal by cwd, so an empty workspace id
    // still finds one running in this chat's tree.
    expect(terminals.hasLiveTerminalsForWorkspace).toHaveBeenCalledWith("", "/work");
  });

  it("keeps a workspace-less chat while a terminal runs in its tree", () => {
    const terminals = { hasLiveTerminalsForWorkspace: vi.fn(() => true) };
    const work = createChatUnloadWork({ terminals, schedules });
    expect(work.hasWork({ id: "a1", cwd: "/work" })).toBe(true);
  });

  it("treats a terminal manager that cannot answer as live work", () => {
    expect(createChatUnloadWork({ terminals: {}, schedules }).hasWork(agent)).toBe(true);
  });

  it("allows unloading when no terminal, queued task or schedule needs the chat", () => {
    const work = createChatUnloadWork({
      terminals: { hasLiveTerminalsForWorkspace: () => false },
      queue: { hasPendingAgentWork: () => false },
      schedules,
    });
    expect(work.hasWork(agent)).toBe(false);
  });

  it("keeps a chat with live terminals or pending queued work", () => {
    const terminals = { hasLiveTerminalsForWorkspace: vi.fn(() => true) };
    expect(createChatUnloadWork({ terminals, schedules }).hasWork(agent)).toBe(true);
    expect(terminals.hasLiveTerminalsForWorkspace).toHaveBeenCalledWith("w1", "/work");
    const queued = createChatUnloadWork({
      terminals: { hasLiveTerminalsForWorkspace: () => false },
      queue: { hasPendingAgentWork: (id) => id === "a1" },
      schedules,
    });
    expect(queued.hasWork(agent)).toBe(true);
  });

  it("captures the schedule guard for the chat being considered", async () => {
    const guard = () => true;
    const captureIdleRuntimeGuard = vi.fn(async () => guard);
    const work = createChatUnloadWork({ terminals: {}, schedules: { captureIdleRuntimeGuard } });
    expect(await work.scheduleGuard("a1")).toBe(guard);
    expect(captureIdleRuntimeGuard).toHaveBeenCalledWith("a1");
  });
});
