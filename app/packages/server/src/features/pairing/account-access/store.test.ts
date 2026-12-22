import { realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { AccountAccessStore } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test("account/app associations survive restart, remain scoped and follow original grant revocation", async () => {
  const parent = await realpath(tmpdir());
  const home = await createTempDir("amble-account-access-", { cleanup: "manual" });
  try {
    const owner = randomUUID(),
      tester = randomUUID(),
      other = randomUUID();
    const target = { workspaceId: "workspace-a", scriptName: "web" };
    let active = true;
    const allows = (id: string, value: typeof target) =>
      active &&
      id === "original" &&
      value.workspaceId === target.workspaceId &&
      value.scriptName === target.scriptName;
    const store = new AccountAccessStore(home, "host-a");
    const [app] = store.syncApps([target, { workspaceId: "workspace-b", scriptName: "web" }]);
    expect(store.appFor(target)).toEqual(app);
    expect(store.appFor({ workspaceId: "workspace-b", scriptName: "web" })).toMatchObject({
      workspaceId: "workspace-b",
    });
    expect(store.appFor({ workspaceId: "missing", scriptName: "web" })).toBeNull();
    store.bindOwner(owner);
    store.associateTester(
      { accountId: tester, appId: app!.appId, deviceGrantId: "original" },
      allows,
    );
    store.associateTester(
      { accountId: tester, appId: app!.appId, deviceGrantId: "original" },
      allows,
    );
    const restored = new AccountAccessStore(home, "host-a");
    expect(restored.resolve(owner, allows)).toMatchObject({ role: "owner" });
    expect(restored.resolve(owner, allows).apps).toHaveLength(2);
    expect(restored.resolve(tester, allows).apps).toEqual([app]);
    expect(restored.resolve(other, allows).apps).toEqual([]);
    expect(() =>
      restored.associateTester(
        { accountId: other, appId: app!.appId, deviceGrantId: "original" },
        allows,
      ),
    ).toThrow("ACCOUNT_GRANT_ALREADY_BOUND");
    expect(() => new AccountAccessStore(home, "host-b")).toThrow("ACCOUNT_HOST_MISMATCH");
    active = false;
    expect(restored.resolve(tester, allows).apps).toEqual([]);
    active = true;
    restored.syncApps([]);
    const [replacement] = restored.syncApps([target]);
    expect(replacement!.appId).not.toBe(app!.appId);
    expect(restored.resolve(tester, allows).apps).toEqual([]);
    restored.bindOwner(null);
    expect(restored.resolve(owner, allows)).toMatchObject({ role: "tester", apps: [] });
  } finally {
    expect(path.dirname(await realpath(home))).toBe(parent);
    expect(path.basename(home).startsWith("amble-account-access-")).toBe(true);
    await removeTempDir(home);
  }
});
