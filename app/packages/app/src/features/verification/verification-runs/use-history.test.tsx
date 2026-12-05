/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useVerificationRunHistory } from "./use-history";
import { createVerificationRunJournal } from "./persistence";
import { verificationFixture, verificationScope } from "./fixtures";
import { createVerificationAuthority, type VerificationAuthorityState } from "./authority";

const account = vi.hoisted(() => ({ generation: 0, listeners: new Set<() => void>() }));
vi.mock("@/features/account-billing/account/session/index", () => ({
  getAccountSessionGeneration: () => account.generation,
  subscribeAccountSession: (listener: () => void) => {
    account.listeners.add(listener);
    return () => account.listeners.delete(listener);
  },
}));
vi.mock("./local", () => ({ verificationRunJournal: null }));
function host() {
  return {
    fetchWorkspaces: vi.fn(async () => ({
      entries: [
        {
          id: verificationScope.workspaceId,
          projectId: verificationScope.projectId,
          workspaceDirectory: verificationScope.cwd,
        },
      ],
      pageInfo: { hasMore: false, nextCursor: null },
    })),
    getCheckoutStatus: vi.fn(async () => ({ error: null })),
    fetchAgent: vi.fn(async (id: string) => ({
      agent: { id, cwd: verificationScope.cwd, workspaceId: verificationScope.workspaceId },
    })),
    fetchAgentTimeline: vi.fn(),
    fetchAgentHistory: vi.fn(),
    readFile: vi.fn(),
    deleteFileEntry: vi.fn(async () => ({ error: null })),
    listTerminals: vi.fn(),
    createTerminal: vi.fn(),
  };
}
async function seeded() {
  let raw: string | null = null;
  const journal = createVerificationRunJournal({
    getItem: () => raw,
    setItem: (_key, value) => {
      raw = value;
    },
    removeItem: () => {
      raw = null;
    },
  });
  await journal.save(verificationFixture(1));
  await journal.save(verificationFixture(2));
  return journal;
}
afterEach(() => {
  cleanup();
  account.listeners.clear();
  account.generation = 0;
});

it("works under StrictMode, and shows restored metadata only after fresh authorization", async () => {
  const client = host(),
    journal = await seeded();
  let allow!: (page: Awaited<ReturnType<typeof client.fetchWorkspaces>>) => void;
  const page = await client.fetchWorkspaces();
  client.fetchWorkspaces.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        allow = resolve;
      }),
  );
  const { result } = renderHook(
    () =>
      useVerificationRunHistory(
        client,
        verificationScope,
        true,
        { projectId: verificationScope.projectId },
        undefined,
        journal,
      ),
    {
      wrapper: ({ children }) => <React.StrictMode>{children}</React.StrictMode>,
    },
  );
  // The second StrictMode setup may finish first; every visible entry still required a fresh host reply.
  await act(async () => {
    allow(page);
  });
  await waitFor(() => expect(result.current.status).toBe("ready"));
  expect(result.current.entries).toHaveLength(2);
  expect(client.getCheckoutStatus).toHaveBeenCalled();
  act(() => result.current.select(verificationFixture(1).run.runId));
  expect(result.current.selected?.result?.status).toBe("failed");
  expect(result.current.selected).not.toHaveProperty("current");
});
it("does no history work while hidden, and hides entries synchronously on a client or scope change", async () => {
  const client = host(),
    journal = await seeded();
  const { result, rerender } = renderHook(
    ({ visible, value, scope }) =>
      useVerificationRunHistory(
        value,
        scope,
        visible,
        { projectId: scope.projectId },
        undefined,
        journal,
      ),
    { initialProps: { visible: false, value: client, scope: verificationScope } },
  );
  expect(result.current.entries).toEqual([]);
  expect(client.fetchWorkspaces).not.toHaveBeenCalled();
  rerender({ visible: true, value: client, scope: verificationScope });
  await waitFor(() => expect(result.current.entries).toHaveLength(2));
  const next = host();
  next.fetchWorkspaces.mockImplementation(() => new Promise(() => {}));
  rerender({ visible: true, value: next, scope: verificationScope });
  expect(result.current.entries).toEqual([]);
  rerender({ visible: false, value: next, scope: { ...verificationScope, workspaceId: "other" } });
  expect(result.current.entries).toEqual([]);
});
it("retires current work immediately on account changes and does not restore history after denial", async () => {
  const client = host(),
    journal = await seeded();
  const { result } = renderHook(() =>
    useVerificationRunHistory(
      client,
      verificationScope,
      true,
      { projectId: verificationScope.projectId },
      undefined,
      journal,
    ),
  );
  await waitFor(() => expect(result.current.entries).toHaveLength(2));
  const originalCurrent = result.current.current;
  client.fetchWorkspaces.mockResolvedValue({
    entries: [],
    pageInfo: { hasMore: false, nextCursor: null },
  });
  act(() => {
    account.generation++;
    for (const notify of account.listeners) notify();
  });
  expect(originalCurrent()).toBe(false);
  expect(result.current.entries).toEqual([]);
  await waitFor(() => expect(result.current.status).toBe("denied"));
});
it("does not resurrect a hidden scope when a delayed authorization finishes", async () => {
  const client = host(),
    journal = await seeded();
  const page = await client.fetchWorkspaces();
  let finish!: (value: typeof page) => void;
  client.fetchWorkspaces.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { result, rerender } = renderHook(
    ({ visible }) =>
      useVerificationRunHistory(
        client,
        verificationScope,
        visible,
        { projectId: verificationScope.projectId },
        undefined,
        journal,
      ),
    { initialProps: { visible: true } },
  );
  rerender({ visible: false });
  await act(async () => finish(page));
  expect(result.current.entries).toEqual([]);
  expect(client.getCheckoutStatus).not.toHaveBeenCalled();
});
it("hides history on denial without Forget or storage mutation, then restores it after fresh granted authorization", async () => {
  const client = host();
  let raw: string | null = null;
  const disk = {
    getItem: vi.fn(() => raw),
    setItem: vi.fn((_key: string, value: string) => {
      raw = value;
    }),
    removeItem: vi.fn(),
  };
  const journal = createVerificationRunJournal(disk);
  await journal.save(verificationFixture(1));
  await journal.save(verificationFixture(2));
  const savedBytes = raw;
  disk.setItem.mockClear();
  const forget = vi.spyOn(journal, "forget");
  const granted = await client.fetchWorkspaces();
  const { result, rerender } = renderHook(
    ({ revision, owner }) =>
      useVerificationRunHistory(
        client,
        verificationScope,
        true,
        {
          projectId: verificationScope.projectId,
          authorityRevision: revision,
        },
        undefined,
        owner,
      ),
    { initialProps: { revision: 0, owner: journal } },
  );
  await waitFor(() => expect(result.current.entries).toHaveLength(2));
  const originalCurrent = result.current.current;

  act(() => result.current.select(verificationFixture(1).run.runId));
  expect(result.current.selected?.run.runId).toBe(verificationFixture(1).run.runId);
  client.fetchWorkspaces.mockResolvedValue({
    entries: [],
    pageInfo: { hasMore: false, nextCursor: null },
  });
  rerender({ revision: 1, owner: journal });
  expect(originalCurrent()).toBe(false);
  expect(result.current.entries).toEqual([]);
  expect(result.current.selected).toBeNull();
  await waitFor(() => expect(result.current.status).toBe("denied"));
  expect(forget).not.toHaveBeenCalled();
  expect(disk.setItem).not.toHaveBeenCalled();
  expect(disk.removeItem).not.toHaveBeenCalled();
  expect(raw).toBe(savedBytes);
  expect(await journal.isForgotten(verificationScope, verificationFixture(1).run.runId)).toBe(
    false,
  );

  let authorize!: (page: typeof granted) => void;
  client.fetchWorkspaces.mockResolvedValue(granted);
  client.fetchWorkspaces.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        authorize = resolve;
      }),
  );
  // Reconstruct the journal as well: preserved history must survive a new app session.
  rerender({ revision: 2, owner: createVerificationRunJournal(disk) });
  expect(result.current.entries).toEqual([]);
  expect(result.current.status).toBe("checking");
  await act(async () => authorize(granted));
  await waitFor(() => expect(result.current.status).toBe("ready"));
  expect(result.current.entries.map((row) => row.run.runId)).toEqual([
    verificationFixture(2).run.runId,
    verificationFixture(1).run.runId,
  ]);
  expect(forget).not.toHaveBeenCalled();
  expect(disk.setItem).not.toHaveBeenCalled();
  expect(disk.removeItem).not.toHaveBeenCalled();
  expect(raw).toBe(savedBytes);
});
it("an older refresh paused after reading rows cannot replace a newer captured outcome", async () => {
  const client = host(),
    journal = await seeded();
  const { result } = renderHook(() =>
    useVerificationRunHistory(
      client,
      verificationScope,
      true,
      { projectId: verificationScope.projectId },
      undefined,
      journal,
    ),
  );
  await waitFor(() => expect(result.current.entries).toHaveLength(2));
  let finishOldAuthorization!: () => void;
  client.getCheckoutStatus.mockResolvedValueOnce({ error: null }).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishOldAuthorization = () => resolve({ error: null });
      }),
  );
  let older!: Promise<void>;
  act(() => {
    older = result.current.refresh();
  });
  await waitFor(() => expect(finishOldAuthorization).toBeTypeOf("function"));
  const captured = verificationFixture(3);
  await act(async () => {
    expect(await result.current.capture(captured.run, captured.result!)).toBe(true);
  });
  expect(result.current.entries).toHaveLength(3);
  await act(async () => {
    finishOldAuthorization();
    await older;
  });
  expect(
    result.current.entries.find((row) => row.run.runId === captured.run.runId)?.result,
  ).toMatchObject({ status: "failed", finishedAt: captured.result!.finishedAt });
});
it("a newer UI refresh does not cancel receipt persistence already awaiting its write", async () => {
  const client = host(),
    journal = await seeded();
  const { result } = renderHook(() =>
    useVerificationRunHistory(
      client,
      verificationScope,
      true,
      { projectId: verificationScope.projectId },
      undefined,
      journal,
    ),
  );
  await waitFor(() => expect(result.current.entries).toHaveLength(2));
  const saveReceipt = journal.saveReceipt.bind(journal);
  let release!: () => void,
    waiting = false;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(journal, "saveReceipt").mockImplementationOnce(async (row, current) => {
    waiting = true;
    await gate;
    return saveReceipt(row, current);
  });
  const captured = verificationFixture(3);
  let pending!: Promise<boolean>;
  act(() => {
    pending = result.current.capture(captured.run, captured.result!);
  });
  await waitFor(() => expect(waiting).toBe(true));
  await act(async () => result.current.refresh());
  expect(result.current.entries).toHaveLength(2);
  await act(async () => {
    release();
    expect(await pending).toBe(true);
  });
  expect(await journal.read(verificationScope)).toHaveLength(3);
  expect(result.current.entries).toHaveLength(3);
});
it("a reference-link refresh shares publication order with an older paused refresh", async () => {
  const client = host(),
    journal = await seeded();
  const { result } = renderHook(() =>
    useVerificationRunHistory(
      client,
      verificationScope,
      true,
      { projectId: verificationScope.projectId, conversationId: "linked-agent" },
      undefined,
      journal,
    ),
  );
  await waitFor(() => expect(result.current.entries).toHaveLength(2));
  const row = result.current.entries[0]!;
  let release!: () => void;
  client.getCheckoutStatus.mockResolvedValueOnce({ error: null }).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve({ error: null });
      }),
  );
  let older!: Promise<void>;
  act(() => {
    older = result.current.refresh();
  });
  await waitFor(() => expect(release).toBeTypeOf("function"));
  await act(async () => {
    expect(await result.current.link(row, [])).toBe(true);
  });
  expect(
    result.current.entries.find((entry) => entry.run.runId === row.run.runId)?.conversationId,
  ).toBe("linked-agent");
  await act(async () => {
    release();
    await older;
  });
  expect(
    result.current.entries.find((entry) => entry.run.runId === row.run.runId)?.conversationId,
  ).toBe("linked-agent");
});
it("a retired capture cannot advance publication order for a replacement owner's pending read", async () => {
  const client = host(),
    journal = await seeded();
  const { result, rerender } = renderHook(
    ({ revision }) =>
      useVerificationRunHistory(
        client,
        verificationScope,
        true,
        { projectId: verificationScope.projectId, authorityRevision: revision },
        undefined,
        journal,
      ),
    { initialProps: { revision: 0 } },
  );
  await waitFor(() => expect(result.current.entries).toHaveLength(2));
  const saveReceipt = journal.saveReceipt.bind(journal);
  let releaseReceipt!: () => void,
    writing = false;
  const gate = new Promise<void>((resolve) => {
    releaseReceipt = resolve;
  });
  vi.spyOn(journal, "saveReceipt").mockImplementationOnce(async (row, current) => {
    writing = true;
    await gate;
    return saveReceipt(row, current);
  });
  let oldCapture!: Promise<boolean>;
  act(() => {
    oldCapture = result.current.capture(verificationFixture(3).run, verificationFixture(3).result!);
  });
  await waitFor(() => expect(writing).toBe(true));
  let releaseNewAuthorization!: () => void;
  client.getCheckoutStatus.mockResolvedValueOnce({ error: null }).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        releaseNewAuthorization = () => resolve({ error: null });
      }),
  );
  rerender({ revision: 1 });
  await waitFor(() => expect(releaseNewAuthorization).toBeTypeOf("function"));
  await act(async () => {
    releaseReceipt();
    expect(await oldCapture).toBe(false);
  });
  await act(async () => releaseNewAuthorization());
  await waitFor(() => expect(result.current.status).toBe("ready"));
  expect(result.current.entries).toHaveLength(2);
});
it("retires permission-only loss and same-client reconnects before callbacks, without deleting durable history", async () => {
  const client = host();
  let raw: string | null = null;
  const disk = {
    getItem: () => raw,
    setItem: vi.fn((_key: string, value: string) => {
      raw = value;
    }),
    removeItem: vi.fn(),
  };
  const journal = createVerificationRunJournal(disk);
  await journal.save({ ...verificationFixture(1), conversationId: "source-agent" });
  disk.setItem.mockClear();
  const forget = vi.spyOn(journal, "forget");
  let live: VerificationAuthorityState = {
    permissions: ["workspace.read"],
    clientGeneration: 1,
    runtimeGeneration: 1,
    connectionEpoch: 1,
    connected: true,
    authFailed: false,
    clientMatches: true,
    workspacePresent: true,
    projectId: verificationScope.projectId,
    cwd: verificationScope.cwd,
  };
  const context = () => {
    const authority = createVerificationAuthority(() => live);
    return {
      projectId: verificationScope.projectId,
      authorityRevision: authority.revision,
      access: authority.access,
      isCurrentAuthority: authority.isCurrent,
    };
  };
  const { result, rerender } = renderHook(
    ({ authority }) =>
      useVerificationRunHistory(client, verificationScope, true, authority, undefined, journal),
    { initialProps: { authority: context() } },
  );
  await waitFor(() => expect(result.current.entries).toHaveLength(1));
  act(() => result.current.select(verificationFixture(1).run.runId));
  const originalCurrent = result.current.current;
  live = { ...live, permissions: [] }; // Same SDK, generation, epoch, workspace and account.
  expect(originalCurrent()).toBe(false);
  expect(
    await result.current.capture(verificationFixture(2).run, verificationFixture(2).result!),
  ).toBe(false);
  rerender({ authority: context() });
  expect(result.current.status).toBe("denied");
  expect(result.current.entries).toEqual([]);
  expect(result.current.selected).toBeNull();
  expect(forget).not.toHaveBeenCalled();
  expect(disk.setItem).not.toHaveBeenCalled();
  expect(disk.removeItem).not.toHaveBeenCalled();

  const granted = await client.fetchWorkspaces();
  let allow!: () => void;
  client.fetchWorkspaces.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        allow = () => resolve(granted);
      }),
  );
  live = { ...live, permissions: ["workspace.read"] };
  rerender({ authority: context() });
  expect(result.current.entries).toEqual([]);
  await act(async () => allow());
  await waitFor(() => expect(result.current.entries).toHaveLength(1));
  expect(originalCurrent()).toBe(false);
  const beforeReconnect = result.current.current;
  live = { ...live, connectionEpoch: 2 }; // Same SDK and permission set.
  expect(beforeReconnect()).toBe(false);
  client.fetchWorkspaces.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        allow = () => resolve(granted);
      }),
  );
  rerender({ authority: context() });
  expect(result.current.entries).toEqual([]);
  await act(async () => allow());
  await waitFor(() => expect(result.current.entries).toHaveLength(1));
  expect(client.fetchAgent).toHaveBeenCalledWith("source-agent");
  expect(forget).not.toHaveBeenCalled();
  expect(disk.setItem).not.toHaveBeenCalled();
  expect(disk.removeItem).not.toHaveBeenCalled();
});
