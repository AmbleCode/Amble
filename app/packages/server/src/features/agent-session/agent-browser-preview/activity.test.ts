import { describe, expect, it, vi } from "vitest";
import type { BrowserToolsExecuteInput } from "../../../server/browser-tools/broker.js";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";
import { AGENT_BROWSER_IDLE_MS, AgentBrowserActivity } from "./index.js";

const BROWSER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const ok = (result: Record<string, unknown>) =>
  ({ requestId: "r", ok: true, result }) as unknown as BrowserToolsResponsePayload;

const liveFrame = (frame: boolean) =>
  ok({
    command: "live_frame",
    browserId: BROWSER,
    dataBase64: frame ? "AAAA" : null,
    mimeType: "image/jpeg",
    width: 640,
    height: 400,
    viewportWidth: 1280,
    viewportHeight: 800,
    paused: frame ? null : "secret",
  });

function setup() {
  let now = 1_000;
  const turns = new Map<string, string>([["agent-a", "turn-1"]]);
  const answers: BrowserToolsResponsePayload[] = [];
  const execute = vi.fn(async (input: BrowserToolsExecuteInput) => {
    if (input.command.command === "live_frame") return answers.shift() ?? liveFrame(true);
    return answers.shift() ?? ok({ command: input.command.command, browserId: BROWSER });
  });
  const broker = { execute };
  const activity = new AgentBrowserActivity({
    broker,
    turnId: (agentId) => turns.get(agentId) ?? null,
    now: () => now,
  });
  const drive = (command: string, agentId = "agent-a", browserId: string = BROWSER) =>
    broker.execute({
      agentId,
      workspaceId: "ws-1",
      command: { command, args: command === "new_tab" ? {} : { browserId } },
    } as unknown as BrowserToolsExecuteInput);
  return {
    activity,
    broker,
    execute,
    drive,
    turns,
    answers,
    advance: (ms: number) => void (now += ms),
  };
}

describe("agent browser activity", () => {
  it("is idle until the agent drives a browser, then names that tab", async () => {
    const { activity, drive } = setup();
    expect(activity.current("agent-a")).toBeNull();
    await drive("click");
    expect(activity.current("agent-a")).toEqual({ browserId: BROWSER, workspaceId: "ws-1" });
    expect(activity.current("agent-b")).toBeNull();
  });

  it("takes the new tab's id from the answer", async () => {
    const { activity, drive } = setup();
    await drive("new_tab");
    expect(activity.current("agent-a")?.browserId).toBe(BROWSER);
  });

  it("goes idle after the idle window", async () => {
    const { activity, drive, advance } = setup();
    await drive("snapshot");
    advance(AGENT_BROWSER_IDLE_MS - 1);
    expect(activity.current("agent-a")).not.toBeNull();
    advance(2);
    expect(activity.current("agent-a")).toBeNull();
  });

  it("stays active while a long action is still running", async () => {
    const { activity, execute, drive, advance } = setup();
    await drive("click");
    let finish: () => void = () => undefined;
    execute.mockImplementationOnce(
      () =>
        new Promise<BrowserToolsResponsePayload>((resolve) => {
          finish = () => resolve(ok({ command: "wait", browserId: BROWSER }));
        }),
    );
    const waiting = drive("wait");
    advance(AGENT_BROWSER_IDLE_MS * 3);
    expect(activity.current("agent-a")).not.toBeNull();
    finish();
    await waiting;
  });

  it("is idle when the turn ends and does not come back in the next turn", async () => {
    const { activity, drive, turns } = setup();
    await drive("click");
    turns.delete("agent-a");
    expect(activity.current("agent-a")).toBeNull();
    turns.set("agent-a", "turn-2");
    expect(activity.current("agent-a")).toBeNull();
  });

  it("forgets a tab the agent closed", async () => {
    const { activity, drive } = setup();
    await drive("click");
    await drive("close_tab");
    expect(activity.current("agent-a")).toBeNull();
  });

  it("does not count a person's view or input as the agent driving", async () => {
    const { activity, drive } = setup();
    await drive("live_frame");
    await drive("live_input");
    expect(activity.current("agent-a")).toBeNull();
  });

  it("does not count a refused or failed command", async () => {
    const { activity, drive, answers } = setup();
    answers.push({
      requestId: "r",
      ok: false,
      error: { code: "browser_tab_not_found", message: "gone", retryable: false },
    } as unknown as BrowserToolsResponsePayload);
    await drive("click", "agent-a", OTHER);
    expect(activity.current("agent-a")).toBeNull();
  });

  it("reads the active tab through the secret-safe frame command only", async () => {
    const { activity, drive, execute } = setup();
    expect(await activity.view("agent-a")).toEqual({ preview: null, frame: null, paused: null });
    expect(execute).not.toHaveBeenCalled();
    await drive("click");
    const view = await activity.view("agent-a");
    expect(view.preview).toEqual({ browserId: BROWSER, workspaceId: "ws-1" });
    expect(view.frame).toMatchObject({ dataBase64: "AAAA", width: 640, height: 400 });
    expect(execute.mock.calls.map(([input]) => input.command.command)).toEqual([
      "click",
      "live_frame",
    ]);
  });

  it("shows no pixels while a secret field has focus", async () => {
    const { activity, drive, answers } = setup();
    await drive("click");
    answers.push(liveFrame(false));
    expect(await activity.view("agent-a")).toMatchObject({ frame: null, paused: "secret" });
  });

  it("drops a frame captured as the turn ended", async () => {
    const { activity, drive, execute, turns } = setup();
    await drive("click");
    execute.mockImplementationOnce(async () => {
      turns.delete("agent-a");
      return liveFrame(true);
    });
    expect(await activity.view("agent-a")).toEqual({ preview: null, frame: null, paused: null });
  });
});

describe("agent browser take control", () => {
  it("refuses a held tab's actions at once, never queues them, and leaves other tabs alone", async () => {
    const { activity, drive, execute } = setup();
    await drive("click");
    activity.take("agent-a", "owner-1");
    execute.mockClear();
    const refused = await drive("click");
    expect(refused.ok).toBe(false);
    expect((await drive("snapshot")).ok).toBe(false);
    expect((await drive("click", "agent-a", OTHER)).ok).toBe(true);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(activity.control("agent-a")).toEqual({ holder: "human", resumeSnapshotRequired: true });
  });

  it("keeps showing the held tab after the idle window", async () => {
    const { activity, drive, advance } = setup();
    await drive("click");
    activity.take("agent-a", "owner-1");
    advance(AGENT_BROWSER_IDLE_MS * 4);
    expect(activity.current("agent-a")).toEqual({ browserId: BROWSER, workspaceId: "ws-1" });
  });

  it("needs a fresh snapshot after hand-back and never resumes by itself", async () => {
    const { activity, drive } = setup();
    await drive("click");
    activity.take("agent-a", "owner-1");
    activity.handBack("agent-a");
    expect((await drive("click")).ok).toBe(false);
    expect((await drive("snapshot")).ok).toBe(true);
    expect((await drive("click")).ok).toBe(true);
    expect(activity.control("agent-a")).toEqual({ holder: "agent", resumeSnapshotRequired: false });
  });

  it("drops an action that was already running when a person took the tab", async () => {
    const { activity, drive, execute } = setup();
    await drive("click");
    execute.mockImplementationOnce(async () => {
      activity.take("agent-a", "owner-1");
      return ok({ command: "click", browserId: BROWSER });
    });
    expect((await drive("snapshot")).ok).toBe(false);
  });

  it("refuses to take with no tab, or to hand back what nobody holds", () => {
    const { activity } = setup();
    expect(() => activity.take("agent-a", "owner-1")).toThrow();
    expect(() => activity.handBack("agent-a")).toThrow();
  });

  it("lets a person's own view and input through while held", async () => {
    const { activity, drive } = setup();
    await drive("click");
    activity.take("agent-a", "owner-1");
    expect((await drive("live_input")).ok).toBe(true);
  });
});
