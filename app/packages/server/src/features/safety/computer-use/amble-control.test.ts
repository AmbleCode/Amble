import pino from "pino";
import { describe, expect, it } from "vitest";
import type { AppAccessEvent } from "./access-requests.js";
import { ComputerUseError } from "./errors.js";
import type { OcuTransport } from "./ocu-transport.js";
import { ComputerUseService } from "./service.js";
import type { AmbleControlSettings, ComputerUseSettings } from "./settings.js";

const logger = pino({ level: "silent" });

const OWNED = { names: new Set(["amble", "open-computer-use"]), pids: new Set([16636]) };
const WINDOWS_LIST = [
  "Amble -- Amble [running, pid=16636, window=Amble]",
  "Notepad -- Notepad [running, pid=100, window=Untitled - Notepad]",
  "open-computer-use -- open-computer-use [running, pid=777, window=Helper]",
].join("\n");

function settingsWith(
  amble: AmbleControlSettings | undefined,
  appAllowlist: string[] = [],
): ComputerUseSettings {
  return { enabled: true, appAllowlist, ...(amble ? { ambleControl: amble } : {}) };
}

interface HarnessOptions {
  platform?: NodeJS.Platform;
  bot?: boolean;
  pendingOwnerApproval?: () => boolean;
  onList?: () => void;
}

function createHarness(initial: ComputerUseSettings, options: HarnessOptions = {}) {
  let settings = initial;
  const events: Array<{ agentId: string; event: AppAccessEvent }> = [];
  const saved: ComputerUseSettings[] = [];
  const helperCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const service = new ComputerUseService({
    readSettings: () => settings,
    saveSettings: (next) => {
      saved.push(next);
      settings = next;
    },
    emitAccessEvent: (agentId, event) => events.push({ agentId, event }),
    hasPromptSurface: () => true,
    ...(options.pendingOwnerApproval
      ? { hasPendingOwnerApproval: options.pendingOwnerApproval }
      : {}),
    ...(options.bot
      ? { isAgentAllowed: async () => false, isBotSwitchedOn: async () => true }
      : {}),
    logger,
    platform: options.platform ?? "linux",
    ownedIdentity: () => OWNED,
    resolveSupport: () => ({ supported: true }),
    resolveLaunch: () => ({ command: "ocu", args: ["mcp"] }),
    createTransport: async (): Promise<OcuTransport> => ({
      async listToolNames() {
        return ["list_apps"];
      },
      async callTool(name, args) {
        helperCalls.push({ name, args });
        if (name === "list_apps") {
          options.onList?.();
          return { content: [{ type: "text", text: WINDOWS_LIST }] };
        }
        const pid = String(args.app ?? "");
        const label = options.platform === "win32" ? `App=Amble (pid ${pid})\n` : "";
        return { content: [{ type: "text", text: `${label}${name} ok` }] };
      },
      async close() {},
    }),
  });
  const requested = () =>
    events.filter(
      (
        entry,
      ): entry is { agentId: string; event: Extract<AppAccessEvent, { type: "requested" }> } =>
        entry.event.type === "requested",
    );
  const settle = async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  };
  return {
    service,
    events,
    saved,
    helperCalls,
    requested,
    settle,
    setSettings(next: ComputerUseSettings) {
      settings = next;
    },
    answer(allow: boolean, index = 0) {
      const entry = requested()[index];
      if (!entry) throw new Error("no card");
      return service.accessRequests.respond({
        agentId: entry.agentId,
        requestId: entry.event.requestId,
        allow,
        owner: true,
      });
    },
  };
}

async function codeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof ComputerUseError) return error.code;
    throw error;
  }
  throw new Error("expected a refusal");
}

const click = (app: string) => ({ app, element_index: 1 });

describe("Amble control switch off", () => {
  it("keeps refusing Amble when no setting is stored", async () => {
    const harness = createHarness(settingsWith(undefined, ["Amble"]));
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APP_PROTECTED",
    );
    expect(harness.helperCalls).toEqual([]);
  });

  it("keeps refusing Amble when the mode is chosen but the switch is off", async () => {
    for (const mode of ["ask", "allowed_apps"] as const) {
      const harness = createHarness(settingsWith({ enabled: false, mode }, ["Amble"]));
      expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
        "COMPUTER_USE_APP_PROTECTED",
      );
      expect(harness.helperCalls).toEqual([]);
      expect(harness.requested()).toEqual([]);
    }
  });

  it("refuses an unlisted Amble as before and an access request names it protected", async () => {
    const harness = createHarness(settingsWith(undefined));
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APP_NOT_ALLOWED",
    );
    const result = await harness.service.requestAppAccess("a1", { app: "Amble" });
    expect(result).toEqual({ status: "unavailable", app: "Amble", reason: "protected_app" });
    expect(harness.requested()).toEqual([]);
  });

  it("states that Amble can never be controlled when listing apps", async () => {
    const harness = createHarness(settingsWith(undefined, ["Notepad"]));
    const result = await harness.service.call("a1", "desktop_list_apps", {});
    const text = result.content.map((block) => block.text ?? "").join("\n");
    expect(text).toContain("Amble itself and its approval prompts can never be controlled.");
  });
});

describe("Amble control, Always ask", () => {
  const ask = settingsWith({ enabled: true, mode: "ask" });

  it("shows an owner approval and runs the action only after Allow", async () => {
    const harness = createHarness(ask);
    const run = harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.settle();
    expect(harness.requested()).toHaveLength(1);
    expect(harness.requested()[0]?.event.once).toBe(true);
    expect(harness.helperCalls).toEqual([]);
    expect(harness.answer(true)).toBe(true);
    const result = await run;
    expect(result.isError).toBeUndefined();
    expect(harness.helperCalls.map((call) => call.name)).toEqual(["click"]);
  });

  it("asks again on every call and never writes the allowlist", async () => {
    const harness = createHarness(ask);
    for (let round = 0; round < 2; round += 1) {
      const run = harness.service.call("a1", "desktop_click", click("Amble"));
      await harness.settle();
      expect(harness.requested()).toHaveLength(round + 1);
      harness.answer(true, round);
      await run;
    }
    expect(harness.saved).toEqual([]);
    expect(harness.helperCalls).toHaveLength(2);
  });

  it("runs nothing when the owner declines or the card expires", async () => {
    const harness = createHarness(ask);
    const run = harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.settle();
    harness.answer(false);
    expect(await codeOf(() => run)).toBe("COMPUTER_USE_APP_NOT_ALLOWED");
    expect(harness.helperCalls).toEqual([]);
  });

  it("does not run when the owner turns the switch off while the card is open", async () => {
    const harness = createHarness(ask);
    const run = harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.settle();
    harness.setSettings(settingsWith({ enabled: false, mode: "ask" }));
    harness.answer(true);
    await expect(run).rejects.toBeInstanceOf(ComputerUseError);
    expect(harness.helperCalls).toEqual([]);
  });

  it("resolves the approval before the call runs, never during it", async () => {
    const harness = createHarness(ask, { platform: "win32" });
    const run = harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.settle();
    expect(harness.helperCalls).toEqual([]);
    harness.answer(true);
    await run;
    // The helper is first contacted for the running list, only after the answer.
    expect(harness.helperCalls[0]?.name).toBe("list_apps");
    expect(harness.helperCalls.map((call) => call.name)).toEqual(["list_apps", "click"]);
    expect(harness.helperCalls[1]?.args.app).toBe("16636");
  });

  it("does not need Amble on the allowlist, and an access request is not needed", async () => {
    const harness = createHarness(ask);
    const result = await harness.service.requestAppAccess("a1", { app: "Amble" });
    expect(result).toEqual({ status: "unavailable", app: "Amble", reason: "ask_each_time" });
    expect(harness.requested()).toEqual([]);
  });

  it("still treats other apps by the allowlist", async () => {
    const harness = createHarness(ask);
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Terminal")))).toBe(
      "COMPUTER_USE_APP_NOT_ALLOWED",
    );
  });
});

describe("Amble control, Allowed apps", () => {
  it("controls a listed Amble without any prompt", async () => {
    const harness = createHarness(settingsWith({ enabled: true, mode: "allowed_apps" }, ["Amble"]));
    const result = await harness.service.call("a1", "desktop_click", click("Amble"));
    expect(result.isError).toBeUndefined();
    expect(harness.requested()).toEqual([]);
    expect(harness.helperCalls.map((call) => call.name)).toEqual(["click"]);
  });

  it("treats an unlisted Amble like any unlisted app and files the normal request", async () => {
    const harness = createHarness(settingsWith({ enabled: true, mode: "allowed_apps" }));
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APP_NOT_ALLOWED",
    );
    expect(harness.helperCalls).toEqual([]);
    const pending = harness.service.requestAppAccess("a1", { app: "Amble" });
    await harness.settle();
    expect(harness.requested()).toHaveLength(1);
    expect(harness.requested()[0]?.event.once).toBeUndefined();
    harness.answer(true);
    expect(await pending).toEqual({ status: "allowed", app: "Amble" });
    expect(harness.saved[0]?.appAllowlist).toEqual(["Amble"]);
    // The grant keeps the owner's Amble choice, it does not reset it.
    expect(harness.saved[0]?.ambleControl).toEqual({ enabled: true, mode: "allowed_apps" });
  });

  it("matches Amble by its name regardless of case or .exe", async () => {
    const harness = createHarness(
      settingsWith({ enabled: true, mode: "allowed_apps" }, ["amble.exe"]),
    );
    await harness.service.call("a1", "desktop_click", click("AMBLE"));
    expect(harness.helperCalls).toHaveLength(1);
  });
});

describe("pending-approval guard", () => {
  const allowed = settingsWith({ enabled: true, mode: "allowed_apps" }, ["Amble", "Notepad"]);

  it("refuses Amble while an owner approval is pending elsewhere", async () => {
    let pending = true;
    const harness = createHarness(allowed, { pendingOwnerApproval: () => pending });
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APPROVAL_PENDING",
    );
    expect(harness.helperCalls).toEqual([]);
    pending = false;
    await harness.service.call("a1", "desktop_click", click("Amble"));
    expect(harness.helperCalls).toHaveLength(1);
  });

  it("refuses Amble while any agent's app-access request is pending", async () => {
    const harness = createHarness(allowed);
    const other = harness.service.requestAppAccess("a2", { app: "Terminal" });
    await harness.settle();
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APPROVAL_PENDING",
    );
    harness.answer(false);
    await other;
    await harness.service.call("a1", "desktop_click", click("Amble"));
  });

  it("refuses Always ask when another card is already waiting, without adding one", async () => {
    const harness = createHarness(settingsWith({ enabled: true, mode: "ask" }), {
      pendingOwnerApproval: () => true,
    });
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APPROVAL_PENDING",
    );
    expect(harness.requested()).toEqual([]);
  });

  it("refuses a second agent in Always ask while the first agent's card is open", async () => {
    const harness = createHarness(settingsWith({ enabled: true, mode: "ask" }));
    const first = harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.settle();
    expect(await codeOf(() => harness.service.call("a2", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APPROVAL_PENDING",
    );
    harness.answer(true);
    await first;
    expect(harness.helperCalls).toHaveLength(1);
  });

  it("re-checks right before the action, after the helper was contacted", async () => {
    let pending = false;
    const harness = createHarness(allowed, {
      platform: "win32",
      pendingOwnerApproval: () => pending,
      onList: () => {
        pending = true;
      },
    });
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APPROVAL_PENDING",
    );
    expect(harness.helperCalls.map((call) => call.name)).toEqual(["list_apps"]);
  });

  it("does not hold other apps back", async () => {
    const harness = createHarness(allowed, { pendingOwnerApproval: () => true });
    await harness.service.call("a1", "desktop_click", click("Notepad"));
    expect(harness.helperCalls).toHaveLength(1);
  });
});

describe("never-targets stay refused with the switch on", () => {
  it.each(["ask", "allowed_apps"] as const)("the helper is refused in %s mode", async (mode) => {
    const harness = createHarness(
      settingsWith({ enabled: true, mode }, ["open-computer-use", "Amble"]),
    );
    expect(
      await codeOf(() => harness.service.call("a1", "desktop_click", click("open-computer-use"))),
    ).toBe("COMPUTER_USE_APP_PROTECTED");
    expect(harness.requested()).toEqual([]);
    expect(harness.helperCalls).toEqual([]);
    const request = await harness.service.requestAppAccess("a1", { app: "open-computer-use" });
    expect(request).toEqual({
      status: "unavailable",
      app: "open-computer-use",
      reason: "protected_app",
    });
  });

  it("refuses the helper by name on Windows too", async () => {
    const harness = createHarness(
      settingsWith({ enabled: true, mode: "allowed_apps" }, ["open-computer-use"]),
      { platform: "win32" },
    );
    expect(
      await codeOf(() =>
        harness.service.call("a1", "desktop_click", click("Open-Computer-Use.exe")),
      ),
    ).toBe("COMPUTER_USE_APP_PROTECTED");
    expect(harness.helperCalls).toEqual([]);
  });

  it("refuses a different name that resolves to Amble's own process", async () => {
    const owned = { names: new Set(["amble"]), pids: new Set([100]) };
    const service = new ComputerUseService({
      readSettings: () => settingsWith({ enabled: true, mode: "allowed_apps" }, ["Notepad"]),
      logger,
      platform: "win32",
      ownedIdentity: () => owned,
      resolveSupport: () => ({ supported: true }),
      resolveLaunch: () => ({ command: "ocu", args: [] }),
      createTransport: async () => ({
        async listToolNames() {
          return [];
        },
        async callTool() {
          return { content: [{ type: "text", text: WINDOWS_LIST }] };
        },
        async close() {},
      }),
    });
    expect(await codeOf(() => service.call("a1", "desktop_click", click("Notepad")))).toBe(
      "COMPUTER_USE_APP_PROTECTED",
    );
  });

  it("never lets a switched-on Bot target Amble", async () => {
    const harness = createHarness(
      settingsWith({ enabled: true, mode: "allowed_apps" }, ["Amble"]),
      { bot: true },
    );
    expect(await codeOf(() => harness.service.call("bot-1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APP_PROTECTED",
    );
    const request = await harness.service.requestAppAccess("bot-1", { app: "Amble" });
    expect(request).toMatchObject({ status: "unavailable", reason: "protected_app" });
  });

  it("never lets Talk, it clicks target Amble", () => {
    const harness = createHarness(settingsWith({ enabled: true, mode: "allowed_apps" }, ["Amble"]));
    expect(() => harness.service.checkOwnerApp("Amble")).toThrow(ComputerUseError);
  });
});

describe("agents cannot widen Amble control", () => {
  it("a call and an Always ask card never save settings", async () => {
    const harness = createHarness(settingsWith({ enabled: true, mode: "ask" }));
    const run = harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.settle();
    harness.answer(true);
    await run;
    expect(harness.saved).toEqual([]);
  });

  it("reports Amble under control for a minute after an action, and not after Stop", async () => {
    const harness = createHarness(settingsWith({ enabled: true, mode: "allowed_apps" }, ["Amble"]));
    expect(harness.service.isAmbleUnderControl()).toBe(false);
    await harness.service.call("a1", "desktop_click", click("Amble"));
    expect(harness.service.isAmbleUnderControl()).toBe(true);
    await harness.service.stopControl("a1");
    expect(harness.service.isAmbleUnderControl()).toBe(false);
  });

  it("does not count another app as controlling Amble", async () => {
    const harness = createHarness(
      settingsWith({ enabled: true, mode: "allowed_apps" }, ["Amble", "Notepad"]),
    );
    await harness.service.call("a1", "desktop_click", click("Notepad"));
    expect(harness.service.isAmbleUnderControl()).toBe(false);
  });
});
