import pino from "pino";
import { describe, expect, it } from "vitest";
import type { AppAccessEvent } from "./access-requests.js";
import { ComputerUseError } from "./errors.js";
import type { OcuTransport } from "./ocu-transport.js";
import { ComputerUseService } from "./service.js";
import { TalkService } from "./talk.js";
import type { AmbleControlSettings, ComputerUseSettings } from "./settings.js";

const logger = pino({ level: "silent" });

const OWNED = { names: new Set(["amble", "open-computer-use"]), pids: new Set([16636]) };
const WINDOWS_LIST = [
  "Amble -- Amble [running, pid=16636, window=Amble]",
  "Notepad -- Notepad [running, pid=100, window=Untitled - Notepad]",
  "open-computer-use -- open-computer-use [running, pid=777, window=Helper]",
].join("\n");

function settingsWith(
  amble: Partial<AmbleControlSettings> | undefined,
  appAllowlist: string[] = [],
): ComputerUseSettings {
  return { enabled: true, appAllowlist, ...(amble ? { ambleControl: amble } : {}) };
}

interface HarnessOptions {
  platform?: NodeJS.Platform;
  bot?: boolean;
  pendingOwnerApproval?: () => boolean;
  onList?: () => void;
  /** Answer every one-action card with Allow, for tests about what happens after approval. */
  approve?: boolean;
  onSend?: (name: string) => void;
  now?: () => number;
  startup?: () => Promise<void>;
  /** "Amble permissions" off for the calling agent. */
  lifted?: boolean;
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
    emitAccessEvent: (agentId, event) => {
      events.push({ agentId, event });
      if (options.approve && event.type === "requested" && event.once) {
        queueMicrotask(() =>
          service.accessRequests.respond({
            agentId,
            requestId: event.requestId,
            allow: true,
            owner: true,
          }),
        );
      }
    },
    ...(options.now ? { now: options.now } : {}),
    hasPromptSurface: () => true,
    ...(options.pendingOwnerApproval
      ? { hasPendingOwnerApproval: options.pendingOwnerApproval }
      : {}),
    ...(options.bot
      ? { isAgentAllowed: async () => false, isBotSwitchedOn: async () => true }
      : {}),
    ...(options.lifted ? { ambleOff: async () => true } : {}),
    logger,
    platform: options.platform ?? "linux",
    ownedIdentity: () => OWNED,
    resolveSupport: () => ({ supported: true }),
    resolveLaunch: () => ({ command: "ocu", args: ["mcp"] }),
    createTransport: async (): Promise<OcuTransport> => (
      await options.startup?.(),
      {
        async listToolNames() {
          return ["list_apps"];
        },
        async callTool(name, args) {
          helperCalls.push({ name, args });
          options.onSend?.(name);
          if (name === "list_apps") {
            options.onList?.();
            return { content: [{ type: "text", text: WINDOWS_LIST }] };
          }
          const pid = String(args.app ?? "");
          const label = options.platform === "win32" ? `App=Amble (pid ${pid})\n` : "";
          return { content: [{ type: "text", text: `${label}${name} ok` }] };
        },
        async close() {},
      }
    ),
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

describe("Amble control with Amble permissions off", () => {
  it("acts without a card and leaves settings unlocked", async () => {
    const harness = createHarness(settingsWith({ enabled: true, mode: "ask" }), { lifted: true });
    await harness.service.call("a1", "desktop_click", click("Amble"));
    expect(harness.requested()).toEqual([]);
    expect(harness.helperCalls.map((call) => call.name)).toEqual(["click"]);
    expect(harness.service.isAmbleUnderControl(60_000)).toBe(false);
  });

  it("still sends nothing to Amble while somebody else's card is up", async () => {
    const harness = createHarness(settingsWith({ enabled: true, mode: "ask" }), {
      lifted: true,
      pendingOwnerApproval: () => true,
    });
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APPROVAL_PENDING",
    );
    expect(harness.helperCalls).toEqual([]);
  });

  it("keeps Amble protected while letting agents control Amble is off", async () => {
    const harness = createHarness(settingsWith(undefined), { lifted: true });
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APP_PROTECTED",
    );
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

describe("a stored or submitted Allowed apps mode", () => {
  const old = settingsWith({ enabled: true, mode: "allowed_apps" }, ["Amble", "amble.exe"]);

  it("still asks for every action, even with Amble on the allowlist", async () => {
    const harness = createHarness(old);
    const run = harness.service.call("a1", "desktop_click", click("AMBLE"));
    await harness.settle();
    expect(harness.requested()).toHaveLength(1);
    expect(harness.helperCalls).toEqual([]);
    harness.answer(false);
    expect(await codeOf(() => run)).toBe("COMPUTER_USE_APP_NOT_ALLOWED");
    expect(harness.helperCalls).toEqual([]);
  });

  it("shows the person what the Allow is for", async () => {
    const harness = createHarness(old);
    const run = harness.service.call("a1", "desktop_type_text", { app: "Amble", text: "bypass" });
    await harness.settle();
    expect(harness.requested()[0]?.event.action).toBe('type text {"text":"bypass"}');
    harness.answer(false);
    await expect(run).rejects.toBeInstanceOf(ComputerUseError);
  });

  it("says when a long action is cut off on the card", async () => {
    const harness = createHarness(old);
    const run = harness.service.call("a1", "desktop_type_text", {
      app: "Amble",
      text: "x".repeat(2000),
    });
    await harness.settle();
    expect(harness.requested()[0]?.event.action).toMatch(/cut off, \d+ characters/);
    harness.answer(false);
    await expect(run).rejects.toBeInstanceOf(ComputerUseError);
  });

  it.each(["Amble.app", "/Applications/Amble.app", "net.lyrestudio.lyre.desktop"])(
    "treats %s as Amble, so listing it gives no unasked control",
    async (name) => {
      const harness = createHarness(settingsWith({ enabled: true, mode: "ask" }, [name]));
      const run = harness.service.call("a1", "desktop_click", click(name));
      await harness.settle();
      expect(harness.requested()).toHaveLength(1);
      harness.answer(false);
      await expect(run).rejects.toBeInstanceOf(ComputerUseError);
      expect(harness.helperCalls).toEqual([]);

      const off = createHarness(settingsWith(undefined, [name]));
      expect(await codeOf(() => off.service.call("a1", "desktop_click", click(name)))).toBe(
        "COMPUTER_USE_APP_PROTECTED",
      );
    },
  );
});

describe("turning it off takes effect before the action is sent", () => {
  const on = settingsWith({ enabled: true, mode: "ask" }, ["Notepad"]);

  it.each([
    ["Amble control", settingsWith({ enabled: false, mode: "ask" }, ["Notepad"]), "Amble"],
    ["computer use", { ...on, enabled: false }, "Amble"],
    ["computer use for another app", { ...on, enabled: false }, "Notepad"],
    ["an app's listing", settingsWith({ enabled: true, mode: "ask" }), "Notepad"],
  ])(
    "stops an approved action when %s is removed while the helper starts",
    async (_, next, app) => {
      let release = () => {};
      const starting = new Promise<void>((resolve) => {
        release = resolve;
      });
      const harness = createHarness(on, { approve: true, startup: () => starting });
      const run = harness.service.call("a1", "desktop_click", click(app));
      await harness.settle();
      harness.setSettings(next);
      release();
      await expect(run).rejects.toBeInstanceOf(ComputerUseError);
      expect(harness.helperCalls).toEqual([]);
      expect(harness.service.isAmbleUnderControl()).toBe(false);
    },
  );

  it("stops an approved action when a card appears while the helper starts", async () => {
    let pending = false;
    let release = () => {};
    const starting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const harness = createHarness(on, {
      approve: true,
      startup: () => starting,
      pendingOwnerApproval: () => pending,
    });
    const run = harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.settle();
    pending = true;
    release();
    expect(await codeOf(() => run)).toBe("COMPUTER_USE_APPROVAL_PENDING");
    expect(harness.helperCalls).toEqual([]);
  });
});

describe("pending-approval guard", () => {
  const allowed = settingsWith({ enabled: true, mode: "ask" }, ["Notepad"]);

  it("refuses Amble while an owner approval is pending elsewhere", async () => {
    let pending = true;
    const harness = createHarness(allowed, {
      approve: true,
      pendingOwnerApproval: () => pending,
    });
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
    const run = harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.settle();
    harness.answer(true, 1);
    await run;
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
      approve: true,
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

  it("counts Amble as driven for a minute after an action, and Stop does not clear it", async () => {
    let now = 1_000;
    const harness = createHarness(settingsWith({ enabled: true, mode: "ask" }), {
      approve: true,
      now: () => now,
    });
    expect(harness.service.isAmbleUnderControl()).toBe(false);
    await harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.service.stopControl("a1");
    expect(harness.service.isAmbleUnderControl()).toBe(true);
    now += 59_999;
    expect(harness.service.isAmbleUnderControl()).toBe(true);
    expect(harness.service.isAmbleUnderControl(3_000)).toBe(false);
    now += 1;
    expect(harness.service.isAmbleUnderControl()).toBe(false);
  });

  it("counts Amble as driven while the action is in flight, however long it takes", async () => {
    let now = 1_000;
    let seen = false;
    const harness = createHarness(settingsWith({ enabled: true, mode: "ask" }), {
      approve: true,
      now: () => now,
      onSend: () => {
        now += 10 * 60_000;
        seen = harness.service.isAmbleUnderControl(1);
      },
    });
    await harness.service.call("a1", "desktop_click", click("Amble"));
    expect(seen).toBe(true);
  });

  it("does not count another app as controlling Amble", async () => {
    const harness = createHarness(
      settingsWith({ enabled: true, mode: "ask" }, ["Amble", "Notepad"]),
    );
    await harness.service.call("a1", "desktop_click", click("Notepad"));
    expect(harness.service.isAmbleUnderControl()).toBe(false);
  });
});

describe("Bots need their own switch on top of the main one", () => {
  const botOptions = { bot: true };
  const both = (mode: "ask" | "allowed_apps", list: string[] = []) =>
    settingsWith({ enabled: true, mode, bots: true }, list);

  it("is refused with the Bots switch off even when Amble control is on", async () => {
    for (const mode of ["ask", "allowed_apps"] as const) {
      const harness = createHarness(
        settingsWith({ enabled: true, mode, bots: false }, ["Amble"]),
        botOptions,
      );
      expect(
        await codeOf(() => harness.service.call("bot-1", "desktop_click", click("Amble"))),
      ).toBe("COMPUTER_USE_APP_PROTECTED");
      expect(await harness.service.requestAppAccess("bot-1", { app: "Amble" })).toMatchObject({
        reason: "protected_app",
      });
      expect(harness.requested()).toEqual([]);
      expect(harness.helperCalls).toEqual([]);
    }
  });

  it("says the owner can allow it in the Bots settings", async () => {
    const harness = createHarness(
      settingsWith({ enabled: true, mode: "ask", bots: false }, ["Amble"]),
      botOptions,
    );
    await expect(harness.service.call("bot-1", "desktop_click", click("Amble"))).rejects.toThrow(
      /Bots settings/,
    );
  });

  it("is refused when the main switch is off, whatever the Bots switch says", async () => {
    const harness = createHarness(
      settingsWith({ enabled: false, mode: "allowed_apps", bots: true }, ["Amble"]),
      botOptions,
    );
    expect(await codeOf(() => harness.service.call("bot-1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APP_PROTECTED",
    );
    expect(harness.helperCalls).toEqual([]);
  });

  it("gets a card on every call in Always ask when both are on", async () => {
    const harness = createHarness(both("ask"), botOptions);
    for (let round = 0; round < 2; round += 1) {
      const run = harness.service.call("bot-1", "desktop_click", click("Amble"));
      await harness.settle();
      expect(harness.requested()).toHaveLength(round + 1);
      expect(harness.helperCalls).toHaveLength(round);
      harness.answer(true, round);
      await run;
    }
    expect(harness.saved).toEqual([]);
  });

  it("asks a Bot for every action even with the old Allowed apps mode", async () => {
    const harness = createHarness(both("allowed_apps", ["Amble"]), botOptions);
    const run = harness.service.call("bot-1", "desktop_click", click("Amble"));
    await harness.settle();
    expect(harness.requested()).toHaveLength(1);
    expect(harness.helperCalls).toEqual([]);
    harness.answer(false);
    await expect(run).rejects.toBeInstanceOf(ComputerUseError);
  });

  it("is still refused while an approval is pending", async () => {
    const harness = createHarness(both("allowed_apps", ["Amble"]), {
      ...botOptions,
      pendingOwnerApproval: () => true,
    });
    expect(await codeOf(() => harness.service.call("bot-1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APPROVAL_PENDING",
    );
    expect(harness.helperCalls).toEqual([]);
  });

  it("never lets a Bot reach the helper", async () => {
    const harness = createHarness(both("allowed_apps", ["open-computer-use"]), botOptions);
    expect(
      await codeOf(() =>
        harness.service.call("bot-1", "desktop_click", click("open-computer-use")),
      ),
    ).toBe("COMPUTER_USE_APP_PROTECTED");
  });

  it("does not gate agents on the Bots switch", async () => {
    const agent = createHarness(settingsWith({ enabled: true, mode: "ask", bots: false }), {
      approve: true,
    });
    await agent.service.call("agent-1", "desktop_click", click("Amble"));
    expect(agent.helperCalls).toHaveLength(1);
  });
});

describe("Talk, it clicks obeys the same switch and modes", () => {
  const typeHello = { command: "type hello", app: "Amble", mode: "live" as const };

  function withTalk(settings: ComputerUseSettings, options: HarnessOptions = {}) {
    const harness = createHarness(settings, options);
    const talk = new TalkService({ service: harness.service, platform: "darwin" });
    return { harness, talk };
  }

  it("is refused with the switch off, as before", async () => {
    const { harness, talk } = withTalk(settingsWith(undefined, ["Amble"]));
    const result = await talk.request(typeHello);
    expect(result.ok).toBe(false);
    expect(harness.helperCalls).toEqual([]);
    expect(() => harness.service.checkOwnerApp("Amble")).toThrow(ComputerUseError);
  });

  it("asks for the owner's confirmation on every command in Always ask", async () => {
    const { harness, talk } = withTalk(settingsWith({ enabled: true, mode: "ask" }));
    for (let round = 0; round < 2; round += 1) {
      const ask = await talk.request(typeHello);
      expect(ask).toMatchObject({ ok: false, status: "needs-confirmation" });
      // Nothing, not even a read of Amble, runs before the confirmation.
      expect(harness.helperCalls).toHaveLength(round);
      const done = await talk.confirm(ask.confirmation!.token, true);
      expect(done).toMatchObject({ ok: true, status: "done" });
    }
    expect(harness.helperCalls.map((call) => call.name)).toEqual(["type_text", "type_text"]);
  });

  it("does not run an Always ask command that was declined or called without approval", async () => {
    const { harness, talk } = withTalk(settingsWith({ enabled: true, mode: "ask" }));
    const ask = await talk.request(typeHello);
    const declined = await talk.confirm(ask.confirmation!.token, false);
    expect(declined.ok).toBe(false);
    expect(
      await codeOf(() => harness.service.callAsOwner("desktop_type_text", click("Amble"))),
    ).toBe("COMPUTER_USE_APP_NOT_ALLOWED");
    expect(harness.helperCalls).toEqual([]);
  });

  it("is still refused while an approval is pending", async () => {
    const { harness, talk } = withTalk(settingsWith({ enabled: true, mode: "ask" }), {
      pendingOwnerApproval: () => true,
    });
    const result = await talk.request(typeHello);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/approval is waiting/);
    expect(harness.helperCalls).toEqual([]);
  });

  it("counts its own waiting confirmation as a pending approval for agents", async () => {
    const { harness, talk } = withTalk(settingsWith({ enabled: true, mode: "ask" }));
    const ask = await talk.request(typeHello);
    expect(await codeOf(() => harness.service.call("a1", "desktop_click", click("Amble")))).toBe(
      "COMPUTER_USE_APPROVAL_PENDING",
    );
    await talk.confirm(ask.confirmation!.token, false);
    const run = harness.service.call("a1", "desktop_click", click("Amble"));
    await harness.settle();
    expect(harness.requested()).toHaveLength(1);
    harness.answer(true);
    await run;
  });
});
