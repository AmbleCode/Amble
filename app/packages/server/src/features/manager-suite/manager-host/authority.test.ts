import { describe, expect, it } from "vitest";
import {
  captureManagerAuthority,
  restoreManagerAuthority,
  type ManagerPrincipalSnapshot,
} from "./index.js";

const project = {
  kind: "project" as const,
  projectId: "finance",
  workspaceId: "reports",
  agentId: "chat",
};
const developer = (): ManagerPrincipalSnapshot => ({
  permissions: ["workspace.read", "workspace.write"],
  developer: { projectIds: ["finance"] },
});
describe("Manager host-issued authority", () => {
  it("restores current durable Developer grants after a request closes without retaining its session", () => {
    let closed = false;
    const ports = { principal: () => developer() };
    const request = captureManagerAuthority(ports, {
      principalId: "device",
      requestId: "approval",
      origin: "user",
      assertRequestCurrent: () => {
        if (closed) throw new Error("closed");
      },
    });
    request.assertScope(project);
    closed = true;
    expect(() => request.assertCurrent()).toThrow("closed");
    const restored = restoreManagerAuthority(ports, request.durablePrincipal!, "continuation");
    restored.assertScope(project);
    expect(restored.origin).toBe("continuation");
  });
  it("refuses revoked, changed or widened grants on a stored approval", () => {
    let principal: ManagerPrincipalSnapshot | null = developer();
    const ports = { principal: () => principal };
    const original = captureManagerAuthority(ports, {
      principalId: "device",
      requestId: "approval",
      origin: "user",
    });
    principal = { permissions: ["workspace.read", "workspace.write", "daemon.manage"] };
    expect(() => restoreManagerAuthority(ports, original.durablePrincipal!, "resume")).toThrow();
    expect(() => original.assertCurrent()).toThrow();
    principal = null;
    expect(() => restoreManagerAuthority(ports, original.durablePrincipal!, "resume")).toThrow();
  });
  it("keeps host history and unapproved projects unavailable to Developers", () => {
    const authority = captureManagerAuthority(
      { principal: developer },
      { principalId: "device", requestId: "read", origin: "user" },
    );
    expect(() => authority.assertScope({ kind: "host" })).toThrow();
    expect(() => authority.assertScope({ ...project, projectId: "private" })).toThrow();
    authority.assertScope(project);
  });
  it("requires authenticated local ownership and refuses corrupt private references", () => {
    expect(() =>
      captureManagerAuthority({ principal: () => null }, { requestId: "read", origin: "user" }),
    ).toThrow();
    expect(() =>
      restoreManagerAuthority(
        { principal: () => null },
        {
          principalKey: "local-owner",
          principalId: "device",
          authorityKey: "forged",
          durable: true,
        },
        "resume",
      ),
    ).toThrow();
  });
  it("shares the one host Manager access domain across verified Owners while retaining the approving principal", () => {
    const ports = {
      principal: () => ({ permissions: ["daemon.manage", "workspace.read", "workspace.write"] }),
    };
    const local = captureManagerAuthority(ports, {
      localOwner: true,
      requestId: "local",
      origin: "user",
    });
    const remote = captureManagerAuthority(ports, {
      principalId: "paired-owner",
      requestId: "remote",
      origin: "user",
    });
    expect(local.principalKey).toBe("owner");
    expect(remote.principalKey).toBe(local.principalKey);
    expect(remote.durablePrincipal?.principalId).toBe("paired-owner");
  });
  it("checks affected task scopes while keeping unrelated project changes independent", () => {
    let principal: ManagerPrincipalSnapshot = {
      permissions: ["workspace.write", "workspace.read"],
      developer: { projectIds: ["finance", "engineering"] },
    };
    const authority = captureManagerAuthority(
      { principal: () => principal },
      { principalId: "device", requestId: "read", origin: "user" },
    );
    principal = {
      permissions: ["workspace.read", "workspace.write"],
      developer: { projectIds: ["engineering", "finance"] },
    };
    authority.assertCurrent();
    principal = developer();
    authority.assertCurrent();
    authority.assertScope(project);
    expect(() => authority.assertScope({ ...project, projectId: "engineering" })).toThrow();
    const restored = restoreManagerAuthority(
      { principal: () => principal },
      authority.durablePrincipal!,
      "finance-continuation",
    );
    restored.assertScope(project);
    principal = { ...developer(), developer: { projectIds: ["finance", "new-project"] } };
    restored.assertScope(project);
    expect(() => restored.assertScope({ ...project, projectId: "engineering" })).toThrow();
  });
});
