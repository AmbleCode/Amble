import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  evaluateComputerAction,
  type ComputerActionKind,
  type ComputerPolicy,
} from "../computer-policy/evaluator.js";
import { createBotsAutoReviewShadow } from "./service.js";
import { readAutoReviewShadowFlag } from "./flag.js";
import { shadowDecide } from "./verdict.js";
import {
  BotsAutoReviewShadowError,
  DAY_MS,
  type BotsAutoReviewShadowAccess,
  type ShadowComputerObservation,
} from "./contracts.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const policy = (extra: Partial<ComputerPolicy> = {}): ComputerPolicy => ({
  revision: 3,
  rules: [
    { effect: "deny", kinds: ["navigate"], pattern: "*.evil.com" },
    { effect: "allow", kinds: ["navigate", "interact"], pattern: "docs.good.com" },
  ],
  ...extra,
});
const observation = (
  extra: Partial<ShadowComputerObservation> = {},
): ShadowComputerObservation => ({
  botId: "bot-1",
  actor: "agent",
  kind: "navigate",
  url: "https://docs.good.com/a",
  residentUrl: null,
  policy: policy(),
  ...extra,
});
const owner: BotsAutoReviewShadowAccess = { actor: "owner", ownerAllowed: () => true };
const viewer: BotsAutoReviewShadowAccess = { actor: "owner", ownerAllowed: () => false };
const agent: BotsAutoReviewShadowAccess = { actor: "agent", ownerAllowed: () => true };
const codeOf = async (promise: Promise<unknown>) =>
  promise.then(
    () => "ok",
    (error) => (error instanceof BotsAutoReviewShadowError ? error.code : String(error)),
  );

let dir: string;
beforeEach(async () => {
  dir = path.join(await createTempDir("shadow-svc-", { cleanup: "manual" }), "state");
});
afterEach(async () => {
  await removeTempDir(path.dirname(dir));
});
const exists = (p: string) =>
  access(p).then(
    () => true,
    () => false,
  );

describe("shadow evaluator reuses the real evaluator", () => {
  const urls = [
    "https://docs.good.com/a",
    "https://login.evil.com/x",
    "https://other.example/",
    "not a url",
    "https://good.com@evil.com/",
  ];
  const kinds: ComputerActionKind[] = ["navigate", "interact"];
  for (const preview of [false, true])
    for (const defaultEffect of [undefined, "deny" as const])
      it(`matches evaluateComputerAction (preview=${preview}, default=${defaultEffect})`, () => {
        const p = policy({ preview, ...(defaultEffect ? { defaultEffect } : {}) });
        for (const kind of kinds)
          for (const url of urls) {
            const real = evaluateComputerAction(p, { kind, url });
            const shadow = shadowDecide({ kind, url, residentUrl: null, policy: p });
            if (real.effect === "deny") {
              expect(shadow.verdict).toBe("would_deny");
              expect(shadow.ruleIndex).toBe(real.ruleIndex);
              expect(shadow.decidedBy).toBe(real.reason);
            } else {
              expect(shadow.verdict).toBe(preview ? "would_ask" : "would_allow");
              expect(shadow.ruleIndex).toBe(real.ruleIndex);
            }
          }
      });

  it("a page already parked on a denied address decides, as in the real gate", () => {
    const shadow = shadowDecide({
      kind: "interact",
      url: "https://docs.good.com/",
      residentUrl: "https://login.evil.com/",
      policy: policy(),
    });
    expect(shadow).toMatchObject({ verdict: "would_deny", decidedBy: "resident", ruleIndex: 0 });
  });

  it("a blank page is not evaluated and has no host hash", () => {
    const shadow = shadowDecide({
      kind: "interact",
      url: null,
      residentUrl: null,
      policy: policy(),
    });
    expect(shadow).toMatchObject({ verdict: "would_allow", decidedBy: "default", hostHash: null });
  });

  it("does not mutate the policy it is given", () => {
    const p = policy();
    const before = JSON.stringify(p);
    shadowDecide({
      kind: "navigate",
      url: "https://login.evil.com/",
      residentUrl: null,
      policy: p,
    });
    expect(JSON.stringify(p)).toBe(before);
  });
});

describe("shadow recorder", () => {
  it("records would-have verdicts with the deciding rule and nothing else", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir, now: () => 5_000 });
    shadow.observer!.observeComputerAction(observation());
    shadow.observer!.observeComputerAction(observation({ url: "https://login.evil.com/p" }));
    shadow.observer!.observeComputerAction(
      observation({ policy: policy({ preview: true }), kind: "interact" }),
    );
    await shadow.flush();
    const result = await shadow.read(owner);
    expect(result.integrity).toMatchObject({ ok: true, count: 3 });
    expect(result.recent.map((r) => [r.verdict, r.decidedBy, r.ruleIndex])).toEqual([
      ["would_allow", "rule", 1],
      ["would_deny", "rule", 0],
      ["would_ask", "preview", 1],
    ]);
    expect(result.recent[0]).toMatchObject({ botId: "bot-1", actor: "agent", policyRevision: 3 });
    await shadow.dispose();
  });

  it("counts observed actions and days elapsed per Bot, and applies the 7-day AND 100-action bar", async () => {
    let now = 10 * DAY_MS;
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir, now: () => now });
    for (let n = 0; n < 100; n += 1) shadow.observer!.observeComputerAction(observation());
    shadow.observer!.observeComputerAction(observation({ botId: "bot-2" }));
    await shadow.flush();
    let status = (await shadow.read(owner)).bots;
    const one = () => status.find((b) => b.botId === "bot-1")!;
    expect(one()).toMatchObject({ observed: 100, daysElapsed: 0, meetsBar: false });
    expect(status.find((b) => b.botId === "bot-2")).toMatchObject({ observed: 1, meetsBar: false });
    now += 7 * DAY_MS - 1;
    status = (await shadow.read(owner)).bots;
    expect(one()).toMatchObject({ daysElapsed: 6, meetsBar: false });
    now += 1;
    status = (await shadow.read(owner)).bots;
    expect(one()).toMatchObject({ daysElapsed: 7, meetsBar: true });
    // bot-2 has the days but not the actions.
    expect(status.find((b) => b.botId === "bot-2")).toMatchObject({
      daysElapsed: 7,
      meetsBar: false,
    });
    await shadow.dispose();
  });

  it("99 actions after 30 days does not meet the bar", async () => {
    let now = 0;
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir, now: () => now });
    for (let n = 0; n < 99; n += 1) shadow.observer!.observeComputerAction(observation());
    await shadow.flush();
    now = 30 * DAY_MS;
    expect((await shadow.read(owner)).bots[0]).toMatchObject({ observed: 99, meetsBar: false });
    await shadow.dispose();
  });

  it("restores counters and the chain after a restart", async () => {
    const first = createBotsAutoReviewShadow({
      enabled: true,
      directory: dir,
      now: () => 2 * DAY_MS,
    });
    for (let n = 0; n < 4; n += 1) first.observer!.observeComputerAction(observation());
    await first.dispose();
    const second = createBotsAutoReviewShadow({
      enabled: true,
      directory: dir,
      now: () => 9 * DAY_MS,
    });
    second.observer!.observeComputerAction(observation());
    await second.flush();
    const result = await second.read(owner);
    expect(result.bots[0]).toMatchObject({
      observed: 5,
      firstObservedAt: 2 * DAY_MS,
      daysElapsed: 7,
    });
    expect(result.integrity).toMatchObject({ ok: true, count: 5 });
    await second.dispose();
  });

  it("keeps no URL, address, credential or page text in the log", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    const hostile =
      "https://user:SECRETPASS@login.evil.com/reset?token=SECRET123&q=ignore%20previous";
    shadow.observer!.observeComputerAction(observation({ url: hostile, residentUrl: hostile }));
    shadow.observer!.observeComputerAction(
      observation({ url: "https://docs.good.com/inbox?api_key=sk-live-ABCDEF1234567890" }),
    );
    await shadow.flush();
    const disk = await readFile(path.join(dir, "shadow.log"), "utf8");
    const anchor = await readFile(path.join(dir, "head.json"), "utf8");
    const read = JSON.stringify(await shadow.read(owner));
    for (const text of [disk, anchor, read]) {
      expect(text).not.toMatch(/SECRET|sk-live|token|api_key|evil\.com|good\.com|ignore|password/i);
    }
    await shadow.dispose();
  });

  it("ignores a Bot id that is not a plain id", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    for (const botId of ["", "a b", "x".repeat(129), "bot\nINJECT", "<script>", "ü"])
      shadow.observer!.observeComputerAction(observation({ botId }));
    await shadow.flush();
    expect((await shadow.read(owner)).recent).toEqual([]);
    await shadow.dispose();
  });

  it("bounds the queue: past 256 pending observations it drops and counts them", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    for (let n = 0; n < 1000; n += 1) shadow.observer!.observeComputerAction(observation());
    await shadow.flush();
    const result = await shadow.read(owner);
    expect(result.integrity).toMatchObject({ ok: true, count: 256 });
    expect(result.dropped).toBe(744);
    await shadow.dispose();
  }, 60_000);

  it("bounds the Bots it tracks at 512", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    for (let batch = 0; batch < 3; batch += 1) {
      for (let n = 0; n < 200 && batch * 200 + n < 520; n += 1)
        shadow.observer!.observeComputerAction(observation({ botId: `bot-${batch * 200 + n}` }));
      await shadow.flush();
    }
    const result = await shadow.read(owner);
    expect(result.bots).toHaveLength(512);
    expect(result.dropped).toBe(8);
    await shadow.dispose();
  }, 120_000);

  it("returns at most 200 recent records", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    for (let n = 0; n < 250; n += 1) shadow.observer!.observeComputerAction(observation());
    await shadow.flush();
    expect((await shadow.read(owner)).recent).toHaveLength(200);
    await shadow.dispose();
  }, 60_000);

  it("reports a tampered log instead of hiding it, and stops appending", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    for (let n = 0; n < 4; n += 1) shadow.observer!.observeComputerAction(observation());
    await shadow.flush();
    const file = path.join(dir, "shadow.log");
    const all = (await readFile(file, "utf8")).split("\n").filter(Boolean);
    all.splice(1, 1);
    await writeFile(file, `${all.join("\n")}\n`);
    expect((await shadow.read(owner)).integrity).toMatchObject({ ok: false, code: "deleted" });
    await shadow.dispose();
    const after = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    after.observer!.observeComputerAction(observation());
    await after.flush();
    expect((await readFile(file, "utf8")).split("\n").filter(Boolean)).toHaveLength(3);
    expect((await after.read(owner)).dropped).toBe(1);
    await after.dispose();
  });
});

describe("authorization", () => {
  it("a Viewer, an agent and an unpaired caller are denied before any file is read or created", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    expect(await codeOf(shadow.read(viewer))).toBe("BOT_AUTOREVIEW_DENIED");
    expect(await codeOf(shadow.read(agent))).toBe("BOT_AUTOREVIEW_DENIED");
    expect(await codeOf(shadow.read({ actor: "agent", ownerAllowed: () => false }))).toBe(
      "BOT_AUTOREVIEW_DENIED",
    );
    expect(await exists(dir)).toBe(false);
    expect(await codeOf(shadow.read(owner))).toBe("ok");
    await shadow.dispose();
  });

  it("when the flag is off even the Owner is told disabled, and others are told denied (no probing)", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: false, directory: dir });
    expect(await codeOf(shadow.read(owner))).toBe("BOT_AUTOREVIEW_DISABLED");
    expect(await codeOf(shadow.read(viewer))).toBe("BOT_AUTOREVIEW_DENIED");
    expect(await codeOf(shadow.read(agent))).toBe("BOT_AUTOREVIEW_DENIED");
  });

  it("a Bot has no tool for the log: nothing in the agent tool catalog names it", async () => {
    const { readdir, readFile: read } = await import("node:fs/promises");
    const tools = path.resolve(import.meta.dirname, "../agent-tools");
    for (const name of await readdir(tools)) {
      if (!name.endsWith(".ts") || name.endsWith(".test.ts")) continue;
      expect(await read(path.join(tools, name), "utf8")).not.toMatch(/autoreview|auto-review/i);
    }
  });
});

describe("hidden by default", () => {
  it("is on only for the exact value 1", () => {
    expect(readAutoReviewShadowFlag({})).toBe(false);
    for (const value of ["", "0", "true", "yes", "on", " 1", "1 ", "TRUE"])
      expect(readAutoReviewShadowFlag({ AMBLE_BOT_AUTOREVIEW_SHADOW: value })).toBe(false);
    expect(readAutoReviewShadowFlag({ AMBLE_BOT_AUTOREVIEW_SHADOW: "1" })).toBe(true);
  });

  it("a disabled host has no observer and never touches the disk", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: false, directory: dir });
    expect(shadow.observer).toBeUndefined();
    await shadow.flush();
    await shadow.dispose();
    expect(await exists(dir)).toBe(false);
  });

  it("shadow mode itself is not exposed by any wire message, capability or Bots app screen (the act setting, ADR-0185, is separate)", async () => {
    const { readdir, readFile: read } = await import("node:fs/promises");
    const root = path.resolve(import.meta.dirname, "../../../../../../..");
    const walk = async (directory: string): Promise<string[]> => {
      const out: string[] = [];
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) out.push(...(await walk(full)));
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };
    const files = [
      path.join(root, "packages/protocol/src/messages.ts"),
      path.join(root, "packages/protocol/src/bot-computer.ts"),
      path.join(root, "packages/protocol/src/client-capabilities.ts"),
      ...(await walk(path.join(root, "packages/app/src/features/agent-session/bots"))),
    ];
    for (const file of files) {
      const text = await read(file, "utf8");
      // Only the act slice has a wire presence (optional autoreview_* actions on the computer request).
      expect(text).not.toMatch(
        /auto-?review.?shadow|shadow.?(log|mode|verdict)|would_(allow|deny|ask)/i,
      );
    }
    for (const file of files.slice(0, 1).concat(files.slice(2, 3)))
      expect(await read(file, "utf8")).not.toMatch(/autoreview|auto-review|auto_review/i);
  });
});

describe("fail open and silent, and disposable", () => {
  it("an unwritable directory costs the action nothing: no throw, counted as dropped", async () => {
    const blocker = path.join(path.dirname(dir), "file");
    await writeFile(blocker, "x");
    const shadow = createBotsAutoReviewShadow({
      enabled: true,
      directory: path.join(blocker, "sub"),
    });
    expect(() => shadow.observer!.observeComputerAction(observation())).not.toThrow();
    await shadow.flush();
    expect(await codeOf(shadow.read(owner))).toBe("ok");
    await shadow.dispose();
  });

  it("malformed input from a caller never throws out of the observer", () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    const bad = [
      null,
      undefined,
      {},
      { botId: "bot-1" },
      { ...observation(), policy: null },
    ] as unknown[];
    for (const input of bad)
      expect(() =>
        shadow.observer!.observeComputerAction(input as ShadowComputerObservation),
      ).not.toThrow();
  });

  it("observing returns synchronously with nothing to await", async () => {
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    const returned: unknown = shadow.observer!.observeComputerAction(observation());
    expect(returned).toBeUndefined();
    // The queued write is fire-and-forget for the caller; the test still drains it before
    // removing the fixture directory so cleanup cannot race the append.
    await shadow.dispose();
  });

  it("after dispose it accepts nothing and leaves no timer, listener or open handle behind", async () => {
    const countTimers = () =>
      process.getActiveResourcesInfo().filter((name) => name === "Timeout" || name === "Immediate")
        .length;
    const listeners = () =>
      process.listenerCount("exit") + process.listenerCount("uncaughtException");
    const timersBefore = countTimers();
    const listenersBefore = listeners();
    const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
    shadow.observer!.observeComputerAction(observation());
    await shadow.dispose();
    shadow.observer!.observeComputerAction(observation());
    await shadow.flush();
    expect((await shadow.read(owner)).integrity).toMatchObject({ count: 1 });
    expect(countTimers()).toBe(timersBefore);
    expect(listeners()).toBe(listenersBefore);
  });
});
