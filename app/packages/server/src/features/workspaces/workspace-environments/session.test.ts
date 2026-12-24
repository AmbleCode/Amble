import { describe, expect, test, vi } from "vitest";
import {
  EnvironmentCommandSchema,
  EnvironmentConnectionSchema,
  EnvironmentRecipeFileSchema,
  WorkspaceEnvironmentsRequestSchema,
  WorkspaceEnvironmentsResponseSchema,
  type WorkspaceEnvironmentsResponse,
} from "@amble/protocol/workspace-environments";
import { createWorkspaceEnvironmentsSession, type WorkspaceEnvironmentsService } from "./index.js";

const scope = { projectId: "project-a", workspaceId: "workspace-a" };
const request = {
  type: "workspace.environments.request",
  requestId: "request-a",
  scope,
  command: { kind: "list" },
};

describe("environment session and schema denials", () => {
  test("denies an app-only viewer before parsing or calling feature owners", async () => {
    const list = vi.fn();
    const authorizeScope = vi.fn();
    const emit = vi.fn();
    const session = createWorkspaceEnvironmentsSession({
      sessionId: "viewer",
      service: { list } as unknown as WorkspaceEnvironmentsService,
      authorized: () => false,
      authorizeScope,
      authorizedNow: () => false,
      emit,
    });
    await session.handle({ ...request, command: { completely: "invalid" } });
    expect(emit.mock.calls[0][0].payload.error.code).toBe("ENVIRONMENT_DENIED");
    expect(authorizeScope).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });

  test("denies cross-project requests and discards late recipe data after revocation", async () => {
    let allowed = false;
    let resolve!: (value: unknown) => void;
    const list = vi.fn(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const emitted: WorkspaceEnvironmentsResponse[] = [];
    const session = createWorkspaceEnvironmentsSession({
      sessionId: "developer",
      service: { list } as unknown as WorkspaceEnvironmentsService,
      authorized: () => true,
      authorizeScope: async () => allowed,
      authorizedNow: () => allowed,
      emit: (value) => emitted.push(value),
    });
    await session.handle(request);
    expect(emitted[0].payload.ok).toBe(false);
    expect(list).not.toHaveBeenCalled();
    allowed = true;
    const pending = session.handle(request);
    await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    allowed = false;
    resolve({ kind: "snapshot", contents: "SECRET_RECIPE", catalog: { version: 1, recipes: [] } });
    await pending;
    expect(JSON.stringify(emitted)).not.toContain("SECRET_RECIPE");
    expect(emitted.at(-1)?.payload).toMatchObject({
      ok: false,
      error: { code: "ENVIRONMENT_DENIED" },
    });
  });

  test("validates bounded connection results and rejects shell options, credentials and traversal", () => {
    const base = {
      type: "ssh",
      host: "fixture.invalid",
      username: "dev",
      port: 22,
      projectRoot: "/workspace",
    };
    expect(EnvironmentConnectionSchema.safeParse(base).success).toBe(true);
    for (const extra of [
      { host: "-oProxyCommand=whoami" },
      { username: "dev && command" },
      { port: 0 },
      { projectRoot: "relative" },
      { projectRoot: "/workspace/../secret" },
      { proxyCommand: "secret" },
      { password: "secret" },
      { pairingCode: "secret" },
    ])
      expect(EnvironmentConnectionSchema.safeParse({ ...base, ...extra }).success).toBe(false);
  });

  test("rejects duplicate recipes, unpaired suspend/resume and arbitrary environment values", () => {
    const command = { file: "node", args: ["recipe.cjs"] };
    const recipe = { id: "test", name: "Test", create: command, destroy: command };
    expect(EnvironmentRecipeFileSchema.safeParse({ version: 1, recipes: [recipe] }).success).toBe(
      true,
    );
    for (const recipes of [
      [recipe, recipe],
      [{ ...recipe, suspend: command }],
      [{ ...recipe, env: { TOKEN: "secret" } }],
    ])
      expect(EnvironmentRecipeFileSchema.safeParse({ version: 1, recipes }).success).toBe(false);
    expect(
      WorkspaceEnvironmentsResponseSchema.safeParse({
        type: "workspace.environments.response",
        payload: {
          requestId: "a",
          ok: false,
          error: { code: "ENVIRONMENT_UNKNOWN", message: "unknown", stdout: "secret" },
        },
      }).success,
    ).toBe(false);
  });

  test("denies path-shaped workspace identifiers and oversized recipe messages", () => {
    expect(
      WorkspaceEnvironmentsRequestSchema.safeParse({
        ...request,
        scope: { ...scope, workspaceId: "../../../outside" },
      }).success,
    ).toBe(false);
    expect(
      WorkspaceEnvironmentsRequestSchema.safeParse({
        ...request,
        command: {
          kind: "save",
          expectedHash: "a".repeat(64),
          contents: "a".repeat(65537),
        },
      }).success,
    ).toBe(false);
  });

  test("accepts real opaque saved socket, pipe and relay IDs without interpreting them as execution paths", () => {
    for (const connectionId of [
      "socket:/tmp/amble.sock",
      "pipe:\\\\.\\pipe\\amble-daemon",
      "relay:wss:https://relay.example.test",
      "direct:127.0.0.1:6767",
    ])
      expect(
        EnvironmentConnectionSchema.safeParse({
          type: "amble",
          connectionId,
          projectRoot: "/workspace",
        }).success,
      ).toBe(true);
    for (const connectionId of ["saved\nother", "saved\0other", "x".repeat(2049)])
      expect(
        EnvironmentConnectionSchema.safeParse({
          type: "amble",
          connectionId,
          projectRoot: "/workspace",
        }).success,
      ).toBe(false);
  });

  test("retains control-character denial at command and connection schema boundaries", () => {
    const ssh = {
      type: "ssh",
      host: "fixture.invalid",
      username: "dev",
      port: 22,
      projectRoot: "/workspace",
    };
    const saved = {
      type: "amble",
      connectionId: "socket:/tmp/amble.sock",
      projectRoot: "/workspace",
    };
    for (let code = 0; code < 32; code += 1) {
      const control = String.fromCharCode(code);
      expect(
        EnvironmentConnectionSchema.safeParse({ ...ssh, projectRoot: `/workspace/${control}root` })
          .success,
      ).toBe(false);
      expect(
        EnvironmentConnectionSchema.safeParse({ ...saved, connectionId: `saved${control}other` })
          .success,
      ).toBe(false);
    }
    expect(
      EnvironmentConnectionSchema.safeParse({
        ...saved,
        connectionId: `saved${String.fromCharCode(127)}other`,
      }).success,
    ).toBe(false);
    for (const control of ["\0", "\r", "\n"]) {
      expect(
        EnvironmentCommandSchema.safeParse({ file: `node${control}other`, args: [] }).success,
      ).toBe(false);
    }
    expect(
      EnvironmentCommandSchema.safeParse({ file: "node", args: ["bad\0argument"] }).success,
    ).toBe(false);
    expect(
      EnvironmentConnectionSchema.safeParse({ ...saved, connectionId: "relay:设备/😀" }).success,
    ).toBe(true);
  });
});
