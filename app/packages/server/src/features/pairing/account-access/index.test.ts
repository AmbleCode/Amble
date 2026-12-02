import { expect, test } from "vitest";
import { resolveAccountAccess, type AccountAccessPolicy } from "./index.js";

function policy(): AccountAccessPolicy {
  return {
    accountId: "tester",
    hostId: "host-a",
    hostOwnerAccountId: "owner",
    apps: [
      { hostId: "host-a", appId: "app-a", workspaceId: "workspace-a", scriptName: "web" },
      { hostId: "host-a", appId: "app-b", workspaceId: "workspace-b", scriptName: "web" },
      { hostId: "host-b", appId: "app-a", workspaceId: "workspace-a", scriptName: "web" },
    ],
    testerGrants: [
      { accountId: "tester", hostId: "host-a", appId: "app-a", deviceGrantId: "grant-a" },
    ],
    allowsTesterGrant: (id, target) =>
      id === "grant-a" && target.workspaceId === "workspace-a" && target.scriptName === "web",
  };
}
test("local host owner restores development authority only for that host", () => {
  const result = resolveAccountAccess({ ...policy(), accountId: "owner" });
  expect(result.role).toBe("owner");
  expect(result.apps.map((app) => app.appId)).toEqual(["app-a", "app-b"]);
});
test("tester restores only matching account, host, app ID and live original grant", () => {
  expect(resolveAccountAccess(policy())).toMatchObject({
    role: "tester",
    apps: [{ appId: "app-a" }],
  });
  for (const change of [
    { accountId: "other" },
    { hostId: "other" },
    { allowsTesterGrant: () => false },
    { testerGrants: [{ ...policy().testerGrants[0]!, appId: "app-b" }] },
    { testerGrants: [{ ...policy().testerGrants[0]!, hostId: "host-b" }] },
  ])
    expect(resolveAccountAccess({ ...policy(), ...change })).toMatchObject({
      role: "tester",
      apps: [],
    });
});
test("removed apps and changed app identities cannot inherit old tester access", () => {
  const original = policy();
  expect(resolveAccountAccess({ ...original, apps: [] }).apps).toEqual([]);
  expect(
    resolveAccountAccess({ ...original, apps: [{ ...original.apps[0]!, appId: "replacement" }] })
      .apps,
  ).toEqual([]);
  expect(() =>
    resolveAccountAccess({ ...original, apps: [original.apps[0]!, original.apps[0]!] }),
  ).toThrow("ACCOUNT_APP_ID_INVALID");
});
