import { Buffer } from "buffer";
import { expect, it, vi } from "vitest";
import {
  authorizeVerificationScope,
  authorizeVerificationConversation,
  collectPendingVerificationRuns,
  readAuthorizedVerificationRuns,
  retainVerificationReceipt,
  linkVerificationReferences,
  type VerificationClient,
} from "./controller";
import type { LibraryArtifact } from "@/features/agent-session/artifacts-library";
import { createVerificationRunJournal } from "./persistence";
import { verificationFixture, verificationScope } from "./fixtures";

function client() {
  const row = verificationFixture();
  return {
    fetchWorkspaces: vi.fn(async () => ({
      entries: [
        {
          id: row.scope.workspaceId,
          projectId: row.scope.projectId,
          workspaceDirectory: row.scope.cwd,
        },
      ],
      pageInfo: { hasMore: false, nextCursor: null },
    })),
    getCheckoutStatus: vi.fn(async () => ({ error: null })),
    fetchAgent: vi.fn(async (id: string) => ({
      agent: { id, cwd: row.scope.cwd, workspaceId: row.scope.workspaceId },
    })),
    fetchAgentHistory: vi.fn(),
    fetchAgentTimeline: vi.fn(),
    readFile: vi.fn(async () => ({ bytes: Buffer.from(JSON.stringify(row.result)) })),
    deleteFileEntry: vi.fn(async () => ({ error: null })),
    listTerminals: vi.fn(),
    createTerminal: vi.fn(),
  };
}
const asClient = (value: ReturnType<typeof client>) => value as unknown as VerificationClient;
const storage = () => ({
  getItem: vi.fn(() => null),
  setItem: vi.fn<(_key: string, _raw: string) => Promise<void>>(async (_key, _raw) => undefined),
  removeItem: vi.fn(),
});
it("does not clean a receipt until storage has acknowledged the historical outcome", async () => {
  const host = client(),
    disk = storage(),
    row = verificationFixture();
  let acknowledge!: () => void;
  disk.setItem.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        acknowledge = resolve;
      }),
  );
  const saving = retainVerificationReceipt({
    client: asClient(host),
    scope: row.scope,
    run: row.run,
    result: row.result!,
    journal: createVerificationRunJournal(disk),
    current: () => true,
  });
  await vi.waitFor(() => expect(disk.setItem).toHaveBeenCalledOnce());
  expect(host.deleteFileEntry).not.toHaveBeenCalled();
  acknowledge();
  expect(await saving).toBe(true);
  expect(host.deleteFileEntry).toHaveBeenCalledExactlyOnceWith({
    cwd: row.scope.cwd,
    path: row.run.path,
  });
  expect(host.createTerminal).not.toHaveBeenCalled();
});
it("retains receipts on save failure and does not infer successful verification", async () => {
  const host = client(),
    disk = storage(),
    row = verificationFixture();
  disk.setItem.mockRejectedValue(new Error("unavailable"));
  expect(
    await retainVerificationReceipt({
      client: asClient(host),
      scope: row.scope,
      run: row.run,
      result: row.result!,
      journal: createVerificationRunJournal(disk),
      current: () => true,
    }),
  ).toBe(false);
  expect(host.deleteFileEntry).not.toHaveBeenCalled();
});
it("requires current exact workspace and project membership, including distinct workspaces sharing a directory", async () => {
  const host = client();
  await expect(
    authorizeVerificationScope(
      asClient(host),
      { ...verificationScope, workspaceId: "foreign" },
      () => true,
    ),
  ).rejects.toThrow("ACCESS_DENIED");
  await expect(
    authorizeVerificationScope(
      asClient(host),
      { ...verificationScope, projectId: "foreign" },
      () => true,
    ),
  ).rejects.toThrow("ACCESS_DENIED");
  expect(host.getCheckoutStatus).not.toHaveBeenCalled();
  await expect(
    authorizeVerificationScope(asClient(host), verificationScope, () => false),
  ).rejects.toThrow();
});
it("matches a Windows folder whichever slash the host and the route use", async () => {
  const host = client();
  host.fetchWorkspaces.mockResolvedValueOnce({
    entries: [
      {
        id: verificationScope.workspaceId,
        workspaceDirectory: "C:\\work\\app",
        projectId: "project",
      },
    ],
    pageInfo: { hasMore: false },
  } as never);
  await expect(
    authorizeVerificationScope(
      asClient(host),
      { ...verificationScope, cwd: "C:/work/app", projectId: "project" },
      () => true,
    ),
  ).resolves.toMatchObject({ cwd: "C:/work/app", projectId: "project" });
});

it("rejects scope retirement during an awaited authorization and revocation after conversation lookup", async () => {
  const host = client();
  let current = true;
  host.getCheckoutStatus.mockImplementationOnce(async () => {
    current = false;
    return { error: null };
  });
  await expect(
    authorizeVerificationScope(asClient(host), verificationScope, () => current),
  ).rejects.toThrow("RETIRED");
  current = true;
  host.fetchAgent.mockImplementationOnce(async (id) => {
    host.getCheckoutStatus.mockResolvedValue({ error: "DENIED" } as never);
    return {
      agent: { id, cwd: verificationScope.cwd, workspaceId: verificationScope.workspaceId },
    };
  });
  await expect(
    authorizeVerificationConversation(asClient(host), verificationScope, "agent", () => current),
  ).rejects.toThrow("ACCESS_DENIED");
});
it("withholds saved reference labels for removed conversations but preserves the historical result", async () => {
  const host = client(),
    row = verificationFixture(),
    journal = createVerificationRunJournal(storage());
  await journal.save({ ...row, conversationId: "missing" });
  host.fetchAgent.mockResolvedValue(null as never);
  const rows = await readAuthorizedVerificationRuns(asClient(host), row.scope, journal, () => true);
  expect(rows[0]).toMatchObject({
    conversationId: null,
    artifacts: [],
    referencesUnavailable: true,
    result: { status: "failed" },
  });
});
it("collects only known bounded receipt IDs and leaves missing or unfinished outcomes unknown", async () => {
  const host = client(),
    row = verificationFixture(),
    journal = createVerificationRunJournal(storage());
  await journal.save({ ...row, result: null });
  host.readFile.mockRejectedValue(new Error("missing"));
  await collectPendingVerificationRuns({
    client: asClient(host),
    scope: row.scope,
    journal,
    current: () => true,
  });
  expect((await journal.read(row.scope))[0]!.result).toBeNull();
  expect(host.deleteFileEntry).not.toHaveBeenCalled();
  expect(host.readFile).toHaveBeenCalledWith(row.scope.cwd, row.run.path, undefined, 16384);
});
it("a delayed receipt preserves the explicit conversation and artifact links committed while authorization awaited", async () => {
  const host = client(),
    row = verificationFixture(),
    journal = createVerificationRunJournal(storage());
  const old = { ...row, result: null, conversationId: "old-agent" };
  await journal.save(old);
  let authorize!: () => void;
  host.getCheckoutStatus.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        authorize = () => resolve({ error: null });
      }),
  );
  const receipt = retainVerificationReceipt({
    client: asClient(host),
    scope: row.scope,
    run: row.run,
    result: row.result!,
    journal,
    current: () => true,
  });
  await vi.waitFor(() => expect(authorize).toBeTypeOf("function"));
  const ref: LibraryArtifact = {
    ...row.scope,
    serverName: "Computer",
    agentId: "new-agent",
    agentTitle: "Linked conversation",
    projectName: "Project",
    workspaceName: "Workspace",
    archived: false,
    key: "new-reference",
    mentionedAt: Date.parse(row.savedAt),
    cursor: { epoch: "saved-epoch", seq: 4 },
    artifact: { kind: "screenshot", id: "saved-capture", label: "Saved capture" },
  };
  expect(
    await linkVerificationReferences({
      client: asClient(host),
      row: old,
      conversationId: "new-agent",
      artifacts: [ref],
      journal,
      current: () => true,
    }),
  ).toBe(true);
  authorize();
  expect(await receipt).toBe(true);
  expect((await journal.read(row.scope))[0]).toMatchObject({
    conversationId: "new-agent",
    artifacts: [{ artifact: { id: "saved-capture" }, cursor: ref.cursor }],
    result: { status: "failed" },
  });
});
