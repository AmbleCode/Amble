import { writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FileComputerPolicyStore } from "./store.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const dirs: string[] = [];
async function directory() {
  const dir = await createTempDir("amble-policy-", { cleanup: "manual" });
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  while (dirs.length) await removeTempDir(dirs.pop()!);
});
const rules = [{ effect: "deny" as const, kinds: ["navigate" as const], pattern: "evil.com" }];

describe("FileComputerPolicyStore", () => {
  it("reads null for an unknown bot and persists with increasing revisions", async () => {
    const dir = await directory();
    const store = new FileComputerPolicyStore(dir);
    expect(await store.get("bot")).toBeNull();
    expect(await store.set("bot", { rules })).toMatchObject({ revision: 1 });
    expect(await store.set("bot", { rules, preview: true }, 1)).toMatchObject({
      revision: 2,
      preview: true,
    });
    const reopened = new FileComputerPolicyStore(dir);
    expect(await reopened.get("bot")).toMatchObject({ revision: 2, rules });
    expect(await reopened.get("other")).toBeNull();
    expect((await readdir(dir)).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  it("rejects a stale expected revision without writing", async () => {
    const store = new FileComputerPolicyStore(await directory());
    await store.set("bot", { rules });
    await expect(store.set("bot", { rules: [] }, 0)).rejects.toMatchObject({
      code: "BOT_COMPUTER_POLICY_CONFLICT",
    });
    expect((await store.get("bot"))?.rules).toEqual(rules);
  });

  it("rejects an invalid policy and does not write it", async () => {
    const store = new FileComputerPolicyStore(await directory());
    await expect(
      store.set("bot", { rules: [{ effect: "deny", kinds: ["navigate"], pattern: "*.com" }] }),
    ).rejects.toMatchObject({ code: "BOT_COMPUTER_POLICY_UNAVAILABLE" });
    expect(await store.get("bot")).toBeNull();
  });

  it("fails closed on a corrupt or tampered file instead of reading no policy", async () => {
    for (const content of [
      "{not json",
      JSON.stringify({ version: 2, policies: {} }),
      JSON.stringify({
        version: 1,
        policies: { bot: { revision: 1, rules: [{ effect: "deny" }] } },
      }),
      JSON.stringify([]),
    ]) {
      const dir = await directory();
      await writeFile(path.join(dir, "policies.json"), content);
      await expect(new FileComputerPolicyStore(dir).get("bot")).rejects.toMatchObject({
        code: "BOT_COMPUTER_POLICY_UNAVAILABLE",
      });
    }
  });

  it("serializes concurrent writers", async () => {
    const store = new FileComputerPolicyStore(await directory());
    await Promise.all(
      Array.from({ length: 8 }, (_, index) => store.set(`bot-${index}`, { rules })),
    );
    for (let index = 0; index < 8; index += 1)
      expect(await store.get(`bot-${index}`)).toMatchObject({ revision: 1 });
  });
});
