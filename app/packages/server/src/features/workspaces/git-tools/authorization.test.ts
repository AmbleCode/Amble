import { expect, test, vi } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import { createGitToolsSessionHandler, GitToolsService } from "./index.js";
import type { GitToolsOperation } from "@getpaseo/protocol/git-tools";
import type { GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
const snapshot: GitToolsSnapshot = {
  workspaceId: "approved",
  head: null,
  branch: "main",
  stateToken: "a".repeat(64),
  stagedCount: 0,
  files: [],
  branches: [],
  stashes: [],
  tags: [],
  remotes: [],
  history: [],
  reflog: [],
  inProgress: null,
};
const request = {
  type: "git.tools.read.request",
  requestId: "read",
  workspaceId: "approved",
  query: { kind: "snapshot" },
} as const;
test("app-only/read-only permissions deny Git on input and output", () => {
  for (const authorization of [
    new SessionAuthorization([]),
    new SessionAuthorization(["workspace.read"]),
    new SessionAuthorization(["workspace.write"], true),
  ]) {
    expect(authorization.allowsInbound(request)).toBe(false);
    expect(
      authorization.allowsOutbound({
        type: "git.tools.read.response",
        payload: { requestId: "read", workspaceId: "approved", result: snapshot },
      }),
    ).toBe(false);
    expect(
      authorization.allowsInbound({ type: "git.tools.execute.request" } as SessionInboundMessage),
    ).toBe(false);
    expect(
      authorization.allowsOutbound({
        type: "git.tools.execute.response",
      } as SessionOutboundMessage),
    ).toBe(false);
  }
  expect(new SessionAuthorization(["workspace.write"]).allowsInbound(request)).toBe(true);
});
test("feature denial precedes workspace resolution and Git execution", async () => {
  const resolveWorkspace = vi.fn(),
    runGit = vi.fn(),
    emit = vi.fn();
  const handler = createGitToolsSessionHandler({
    authorize: async () => false,
    resolveWorkspace,
    runGit,
    emit,
    invalidate: vi.fn(),
  });
  await handler(request);
  expect(resolveWorkspace).not.toHaveBeenCalled();
  expect(runGit).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledWith({
    type: "rpc_error",
    payload: {
      requestId: "read",
      requestType: request.type,
      code: "GIT_TOOLS_DENIED",
      error: "GIT_TOOLS_DENIED",
    },
  });
});
test.each([
  { kind: "remoteAdd", name: "origin", url: "https://example.com/repo.git" },
  { kind: "remoteSet", name: "origin", url: "https://example.com/repo.git" },
  { kind: "remoteRemove", name: "origin", confirm: true },
  { kind: "fetch", remote: "origin" },
] as GitToolsOperation[])(
  "non-Owner network operation $kind denies before metadata/credential lookup or child launch",
  async (operation) => {
    const resolveWorkspace = vi.fn(),
      runGit = vi.fn();
    const service = new GitToolsService({
      authorize: async () => true,
      canManageNetwork: async () => false,
      resolveWorkspace,
      runGit,
      invalidate: vi.fn(),
    });
    await expect(service.execute("approved", operation, null, "a".repeat(64))).rejects.toThrow(
      "GIT_TOOLS_OWNER_REQUIRED",
    );
    expect(resolveWorkspace).not.toHaveBeenCalled();
    expect(runGit).not.toHaveBeenCalled();
    await service.dispose();
  },
);
