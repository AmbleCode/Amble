import { describe, expect, it, vi } from "vitest";
import type { ComputerUseResult, ComputerUseStatus } from "./service.js";
import { TalkService, type TalkComputerUse } from "./talk.js";

const status: ComputerUseStatus = {
  enabled: true,
  appAllowlist: ["Fixture"],
  ambleControl: { enabled: false, mode: "ask", bots: false },
  helperInstalled: true,
  supported: true,
};

function fixture(options: { failOn?: string } = {}) {
  const calls: Array<{ name: string; input: Record<string, unknown> }> = [];
  const checked: string[] = [];
  const stopped: string[] = [];
  const service: TalkComputerUse = {
    status: () => status,
    checkOwnerApp: (app) => {
      checked.push(app);
      if (app !== "Fixture" && app !== "Safari") throw new Error(`"${app}" is not allowlisted`);
    },
    callAsOwner: async (name, input): Promise<ComputerUseResult> => {
      calls.push({ name, input: input as Record<string, unknown> });
      if (options.failOn === name)
        return { content: [{ type: "text", text: "failed" }], isError: true };
      return { content: [{ type: "text", text: `${name} ok` }] };
    },
    stopControl: async (caller) => {
      stopped.push(caller);
      return true;
    },
  };
  return { service, calls, checked, stopped };
}

describe("Talk, it clicks service", () => {
  it("dry-run captures the app as a read and posts no input", async () => {
    const f = fixture();
    const talk = new TalkService({ service: f.service, platform: "darwin" });
    const result = await talk.request({ command: "type hello", app: "Fixture", mode: "dry-run" });
    expect(result).toMatchObject({ ok: true, route: "instant", status: "preview", app: "Fixture" });
    expect(result.steps).toMatchObject([
      { description: 'type "hello"', verdict: "allow", ran: false },
    ]);
    expect(f.calls.map((call) => call.name)).toEqual(["desktop_get_app_state"]);
  });

  it("live runs an allowed action through the helper", async () => {
    const f = fixture();
    const talk = new TalkService({ service: f.service, platform: "darwin" });
    const result = await talk.request({ command: "type hello", app: "Fixture", mode: "live" });
    expect(result.ok).toBe(true);
    expect(f.calls.find((call) => call.name === "desktop_type_text")?.input).toEqual({
      app: "Fixture",
      text: "hello",
    });
  });

  it("never runs a denied action", async () => {
    const f = fixture();
    const talk = new TalkService({ service: f.service, platform: "darwin" });
    const result = await talk.request({
      command: 'type "sudo rm -rf ~"',
      app: "Fixture",
      mode: "live",
    });
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/Refused/);
    expect(f.calls.some((call) => call.name === "desktop_type_text")).toBe(false);
  });

  it("asks before send/delete shortcuts with a one-use confirmation token", async () => {
    const f = fixture();
    const talk = new TalkService({ service: f.service, platform: "darwin" });
    const ask = await talk.request({
      command: "press cmd+return",
      app: "Fixture",
      mode: "live",
    });
    expect(ask).toMatchObject({ ok: false, status: "needs-confirmation" });
    expect(f.calls.some((call) => call.name === "desktop_press_key")).toBe(false);
    const token = ask.confirmation!.token;
    const denied = await talk.confirm(token, false);
    expect(denied.ok).toBe(false);
    expect(f.calls.some((call) => call.name === "desktop_press_key")).toBe(false);
    expect((await talk.confirm(token, true)).ok).toBe(false);

    const again = await talk.request({
      command: "press cmd+return",
      app: "Fixture",
      mode: "live",
    });
    const approved = await talk.confirm(again.confirmation!.token, true);
    expect(approved.ok).toBe(true);
    expect(f.calls.find((call) => call.name === "desktop_press_key")?.input).toEqual({
      app: "Fixture",
      key: "cmd+return",
    });
  });

  it("expires a waiting confirmation and Stop invalidates pending confirmations", async () => {
    let now = 1000;
    const f = fixture();
    const talk = new TalkService({
      service: f.service,
      platform: "darwin",
      now: () => now,
      confirmationTtlMs: 500,
    });
    const ask = await talk.request({
      command: "press cmd+delete",
      app: "Fixture",
      mode: "live",
    });
    now = 2000;
    expect((await talk.confirm(ask.confirmation!.token, true)).message).toMatch(/expired/);

    const waiting = await talk.request({
      command: "press cmd+delete",
      app: "Fixture",
      mode: "live",
    });
    await talk.stop();
    expect((await talk.confirm(waiting.confirmation!.token, true)).ok).toBe(false);
    expect(f.stopped).toContain("owner-talk");
  });

  it("scrolls with helper keys, remembers the scroll for again, refuses clicks and launches an allowlisted app", async () => {
    const f = fixture();
    const launch = vi.fn(async () => undefined);
    let now = 1000;
    const talk = new TalkService({
      service: f.service,
      platform: "darwin",
      launchApp: launch,
      now: () => now,
    });
    const scroll = await talk.request({ command: "scroll down 2", app: "Fixture", mode: "live" });
    expect(scroll.ok).toBe(true);
    expect(
      f.calls.filter((call) => call.name === "desktop_press_key").map((call) => call.input.key),
    ).toEqual(["Down", "Down"]);
    now = 3000;
    await talk.request({ command: "again", app: "Fixture", mode: "live" });
    expect(
      f.calls.filter((call) => call.name === "desktop_press_key").map((call) => call.input.key),
    ).toEqual(["Down", "Down", "Down", "Down"]);

    const click = await talk.request({ command: "click", app: "Fixture", mode: "live" });
    expect(click.ok).toBe(false);
    expect(click.message).toMatch(/Pointer clicks are unavailable/);

    const open = await talk.request({ command: "open Safari", app: "Fixture", mode: "live" });
    expect(open.ok).toBe(true);
    expect(f.checked).toContain("Safari");
    expect(launch).toHaveBeenCalledWith("Safari");

    const chat = await talk.request({
      command: "find Jev in the directory",
      app: "Fixture",
      mode: "live",
    });
    expect(chat).toMatchObject({ route: "chat", ok: true });
  });

  it("reports a failed helper call and stops", async () => {
    const f = fixture({ failOn: "desktop_type_text" });
    const talk = new TalkService({ service: f.service, platform: "darwin" });
    const result = await talk.request({ command: "type hello", app: "Fixture", mode: "live" });
    expect(result).toMatchObject({ ok: false, status: "error", message: "failed" });
  });
});
