import { expect, test } from "vitest";
import { Session } from "./session.js";
import { SessionAuthorization } from "./authorization/index.js";

interface Principal {
  permissions: string[];
}

/** Inert Session prototype, as in the other Session policy suites: no listeners or providers. */
function fixture(overrides: Record<string, unknown> = {}, principal?: Principal) {
  let current: Principal | undefined = principal ?? {
    permissions: ["workspace.read", "workspace.write", "daemon.manage"],
  };
  const session = Object.assign(Object.create(Session.prototype) as Session, {
    isCleanedUp: false,
    viewerDesktop: false,
    isRemote: true,
    principalId: "device",
    authorization: new SessionAuthorization(["workspace.read", "workspace.write", "daemon.manage"]),
    revalidatePrincipal: (id: string) => (id === "device" ? current : undefined),
    ...overrides,
  });
  return { session, revoke: () => (current = undefined) };
}

// Tasks (and the Linear/Jira credentials behind them) are Owner-only.
test("an Owner principal can reach the task tracker", () => {
  expect(fixture().session.allowsWorkspaceManagement()).toBe(true);
});

// Not carried: the two Developer cases ("a Developer principal ..." and "an approved-developer
// session policy ..."). The Developer access level is not part of Amble. The viewer,
// missing-permission and revoked-principal cases below still deny the task tracker.

test("an app-only viewer cannot reach the task tracker", () => {
  const f = fixture({
    viewerDesktop: true,
    authorization: new SessionAuthorization(["workspace.read"]),
  });
  expect(f.session.allowsWorkspaceManagement()).toBe(false);
});

test.each([["workspace.read", "workspace.write"], ["daemon.manage"]])(
  "missing permissions %j deny the task tracker",
  (...permissions) => {
    const f = fixture({ authorization: new SessionAuthorization(permissions) });
    expect(f.session.allowsWorkspaceManagement()).toBe(false);
  },
);

test("a revoked or unknown remote principal loses the task tracker", () => {
  const f = fixture();
  expect(f.session.allowsWorkspaceManagement()).toBe(true);
  f.revoke();
  expect(f.session.allowsWorkspaceManagement()).toBe(false);
  expect(fixture({ principalId: undefined }).session.allowsWorkspaceManagement()).toBe(false);
});
