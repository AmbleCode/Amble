import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createBotsAutoReviewShadow } from "../autoreview-shadow/service.js";
import { createBotsAutoReviewAct } from "./service.js";
import { createBotsAutoReviewActRpc, type BotsAutoReviewActRpcAccess } from "./rpc.js";
import { ACT_SIGNOFF_ACK, ACT_SIGNOFF_FILE } from "./contracts.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const target = { serverId: "host", agentId: "bot-1", dotId: "dot", workspaceId: "ws" };
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => removeTempDir(dir)));
});
const owner: BotsAutoReviewActRpcAccess = {
  ownerId: "owner",
  callerId: "local-owner",
  actor: "owner",
  authorize: async () => true,
};

async function setup(signed: boolean) {
  const dir = await createTempDir("act-rpc-", { cleanup: "manual" });
  dirs.push(dir);
  const shadow = createBotsAutoReviewShadow({ enabled: true, directory: dir });
  const act = createBotsAutoReviewAct({ directory: dir, log: shadow.log });
  if (signed)
    await writeFile(
      path.join(dir, ACT_SIGNOFF_FILE),
      JSON.stringify({
        version: 1,
        scope: "autoreview-act",
        signedOffBy: "t",
        signedOffAt: "2026-11-23",
        acknowledgement: ACT_SIGNOFF_ACK,
      }),
    );
  const rpc = createBotsAutoReviewActRpc({
    serverId: "host",
    act,
    scope: async (_access, agentId) =>
      agentId === "bot-1" ? { dotId: "dot", workspaceId: "ws" } : null,
  });
  return { dir, rpc, act };
}
const read = { action: "autoreview_read", ...target } as const;

describe("auto-review act owner request", () => {
  it("is hidden until signed off: only the fact, and enabling is refused", async () => {
    const { rpc } = await setup(false);
    expect(await rpc.execute(owner, read)).toMatchObject({
      signedOff: false,
      setting: null,
      shadow: null,
      recent: [],
    });
    await expect(
      rpc.execute(owner, { action: "autoreview_enable", ...target, maxPerHour: 1, maxPerDay: 1 }),
    ).rejects.toThrow("BOT_COMPUTER_DENIED");
  });

  it("enables with stated limits, shows them, revokes, and the kill switch clears them", async () => {
    const { rpc } = await setup(true);
    const on = await rpc.execute(owner, {
      action: "autoreview_enable",
      ...target,
      maxPerHour: 3,
      maxPerDay: 10,
    });
    expect(on).toMatchObject({ outcome: "enabled", signedOff: true });
    expect(on.setting).toMatchObject({ maxPerHour: 3, maxPerDay: 10 });
    expect(on.shadow).toMatchObject({ chainOk: true, observed: 0, complete: false });
    expect((await rpc.execute(owner, read)).setting).not.toBeNull();
    expect(await rpc.execute(owner, { action: "autoreview_disable", ...target })).toMatchObject({
      outcome: "disabled",
      setting: null,
    });
    await rpc.execute(owner, {
      action: "autoreview_enable",
      ...target,
      maxPerHour: 1,
      maxPerDay: 1,
    });
    expect(await rpc.execute(owner, { action: "autoreview_kill", ...target })).toMatchObject({
      outcome: "killed",
      setting: null,
    });
  });

  it("turning it off needs no sign-off", async () => {
    const { rpc, dir } = await setup(true);
    await rpc.execute(owner, {
      action: "autoreview_enable",
      ...target,
      maxPerHour: 1,
      maxPerDay: 1,
    });
    await rm(path.join(dir, ACT_SIGNOFF_FILE));
    expect(await rpc.execute(owner, { action: "autoreview_disable", ...target })).toMatchObject({
      outcome: "disabled",
    });
  });

  it("an agent, a Viewer or an unpaired caller is refused before anything is read", async () => {
    const { rpc, dir } = await setup(true);
    const before = await readdir(dir);
    for (const access of [
      { ...owner, actor: "agent" as const },
      { ...owner, authorize: async () => false },
      { ...owner, ownerId: "someone" },
    ])
      for (const request of [
        read,
        { action: "autoreview_enable", ...target, maxPerHour: 1, maxPerDay: 1 },
        { action: "autoreview_disable", ...target },
        { action: "autoreview_kill", ...target },
      ] as const)
        await expect(rpc.execute(access, request)).rejects.toThrow("BOT_COMPUTER_DENIED");
    expect(await readdir(dir)).toEqual(before);
  });

  it("a request for another host or another Bot's scope is refused", async () => {
    const { rpc } = await setup(true);
    await expect(rpc.execute(owner, { ...read, serverId: "other" })).rejects.toThrow(
      "BOT_COMPUTER_DENIED",
    );
    await expect(rpc.execute(owner, { ...read, agentId: "bot-2" })).rejects.toThrow(
      "BOT_COMPUTER_DENIED",
    );
    await expect(rpc.execute(owner, { ...read, dotId: "x" })).rejects.toThrow(
      "BOT_COMPUTER_DENIED",
    );
  });

  it("limits above the ceiling are invalid, missing limits take the defaults, and an aborted request does nothing", async () => {
    const { rpc } = await setup(true);
    await expect(
      rpc.execute(owner, { action: "autoreview_enable", ...target, maxPerHour: 99, maxPerDay: 99 }),
    ).rejects.toThrow("BOT_COMPUTER_INVALID");
    // The limits are optional previous-release fields on the wire; a request without them gets
    // the host's defaults, never an unlimited setting.
    expect(await rpc.execute(owner, { action: "autoreview_enable", ...target })).toMatchObject({
      outcome: "enabled",
      setting: { maxPerHour: 20, maxPerDay: 200 },
    });
    const controller = new AbortController();
    controller.abort();
    await expect(rpc.execute(owner, read, controller.signal)).rejects.toThrow(
      "BOT_COMPUTER_DENIED",
    );
  });
});

describe("auto-review act is out of an agent's reach", () => {
  it("no agent tool, no Settings route and no other host file mentions it", async () => {
    const root = path.resolve(here, "..");
    for (const dir of ["agent-tools", "native-mcp", "slack-tools"]) {
      for (const file of await readdir(path.join(root, dir)).catch(() => [] as string[])) {
        if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
        const text = await readFile(path.join(root, dir, file), "utf8");
        expect(text, `${dir}/${file}`).not.toMatch(/autoreview|autoReview|auto-review/i);
      }
    }
  });

  it("the act feature has no port to the computer service, connections, approvals or agents", async () => {
    for (const file of ["service.ts", "rpc.ts", "store.ts", "signoff.ts"]) {
      const text = await readFile(path.join(here, file), "utf8");
      expect(text, file).not.toMatch(
        /from "[^"]*(computer-actions|connections|owner-approvals|agent-tools|agent-manager)/,
      );
    }
  });
});
