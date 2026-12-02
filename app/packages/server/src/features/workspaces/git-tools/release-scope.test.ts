import { expect, test, vi } from "vitest";
import { Session } from "../../../server/session.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import { GitToolsService, createGitToolsSessionHandler } from "./index.js";

const deferredReads = [
  "repositorySettings",
  "remotePublicationPreview",
  "projectGitPolicy",
  "remoteProtectionPreview",
  "remoteBranchDeletionPreview",
  "remoteBranchCleanupPreview",
  "remoteTagProtectionPreview",
  "remoteTagDeletionPreview",
];
const deferredWrites = [
  "repositorySettingSet",
  "tagPublish",
  "remoteBranchDelete",
  "projectGitPolicySet",
  "remoteProtectionSet",
  "remoteBranchDeleteReviewed",
  "remoteBranchCleanupDelete",
  "remoteTagProtectionSet",
  "remoteTagDeleteReviewed",
  "remoteTagDelete",
  "replayStart",
  "replayContinue",
  "replaySkip",
  "replayKeepEmpty",
  "replayEditCommit",
];

function fixture() {
  const authorization = new SessionAuthorization(["workspace.write"]);
  const session: Session = Object.create(Session.prototype);
  Object.assign(session, { authorization, viewerDesktop: false });
  const ports = {
    authorize: async () => session.allowsPermission("workspace.write"),
    resolveWorkspace: vi.fn(async () => null),
    runGit: vi.fn(),
    runGitBytes: vi.fn(),
    invalidate: vi.fn(),
    canManageNetwork: vi.fn(async () => true),
    authorizeRuntime: vi.fn(async () => true),
    trustedReplayRuntime: vi.fn(),
    replayHome: "unused-stability-test-home",
    emit: vi.fn(),
  };
  return { authorization, ports };
}

test("deferred direct reads and writes refuse before resolution, Git, network or editor admission", async () => {
  const f = fixture();
  const service = new GitToolsService(f.ports);
  try {
    for (const kind of deferredReads)
      await expect(Reflect.apply(service.read, service, ["w", { kind }])).rejects.toMatchObject({
        code: "GIT_TOOLS_UNSUPPORTED",
      });
    for (const kind of deferredWrites)
      await expect(
        Reflect.apply(service.execute, service, ["w", { kind }, null, "a".repeat(64)]),
      ).rejects.toMatchObject({ code: "GIT_TOOLS_UNSUPPORTED" });
    expect(await service.refreshReplayReadiness()).toBe(false);
    expect(service.replayRuntimeAvailable()).toBe(false);
    for (const call of [
      f.ports.resolveWorkspace,
      f.ports.runGit,
      f.ports.runGitBytes,
      f.ports.invalidate,
      f.ports.canManageNetwork,
      f.ports.authorizeRuntime,
      f.ports.trustedReplayRuntime,
    ])
      expect(call).not.toHaveBeenCalled();
  } finally {
    await service.dispose();
  }
});

test("forged feature RPCs have correlated unsupported errors and live Session withdrawal still wins", async () => {
  const f = fixture();
  const handler = createGitToolsSessionHandler(f.ports);
  try {
    for (const [type, kinds] of [
      ["git.tools.read.request", deferredReads],
      ["git.tools.execute.request", deferredWrites],
    ] as const) {
      for (const kind of kinds) {
        const message = {
          type,
          requestId: kind,
          workspaceId: "w",
          expectedHead: null,
          expectedState: "a".repeat(64),
          query: { kind },
          operation: { kind },
        };
        await Reflect.apply(handler, undefined, [message]);
        expect(f.ports.emit).toHaveBeenLastCalledWith({
          type: "rpc_error",
          payload: {
            requestId: kind,
            requestType: type,
            code: "GIT_TOOLS_UNSUPPORTED",
            error: "GIT_TOOLS_UNSUPPORTED",
          },
        });
      }
    }
    f.authorization.replacePermissions([]);
    await Reflect.apply(handler, undefined, [
      {
        type: "git.tools.execute.request",
        requestId: "withdrawn",
        workspaceId: "w",
        operation: { kind: "replayStart" },
      },
    ]);
    expect(f.ports.emit).toHaveBeenLastCalledWith({
      type: "rpc_error",
      payload: {
        requestId: "withdrawn",
        requestType: "git.tools.execute.request",
        code: "GIT_TOOLS_DENIED",
        error: "GIT_TOOLS_DENIED",
      },
    });
    expect(f.ports.resolveWorkspace).not.toHaveBeenCalled();
    expect(f.ports.runGit).not.toHaveBeenCalled();
    expect(f.ports.canManageNetwork).not.toHaveBeenCalled();
  } finally {
    await handler.dispose();
  }
});

test("ordinary reads and managed inspection reach the existing workspace boundary; unknown old-peer input grants nothing", async () => {
  const f = fixture();
  const service = new GitToolsService(f.ports);
  try {
    for (const query of [{ kind: "snapshot" }, { kind: "replayInspect" }])
      await expect(Reflect.apply(service.read, service, ["w", query])).rejects.toMatchObject({
        code: "GIT_TOOLS_WORKSPACE_UNAVAILABLE",
      });
    expect(f.ports.resolveWorkspace).toHaveBeenCalledTimes(2);
    await expect(
      Reflect.apply(service.execute, service, [
        "w",
        { kind: "unrecognized-peer-action" },
        null,
        "a".repeat(64),
      ]),
    ).rejects.toThrow();
    expect(f.ports.resolveWorkspace).toHaveBeenCalledTimes(2);
    expect(f.ports.runGit).not.toHaveBeenCalled();
  } finally {
    await service.dispose();
  }
});
