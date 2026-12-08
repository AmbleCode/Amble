import { describe, expect, test, vi } from "vitest";
import type {
  EnvironmentData,
  EnvironmentReview,
  EnvironmentSnapshot,
} from "@getpaseo/protocol/workspace-environments";
import { WorkspaceEnvironmentsModel } from "./model";

const hash = "a".repeat(64);
const snapshot: EnvironmentSnapshot = {
  kind: "snapshot",
  contents: '{"version":1,"recipes":[]}',
  catalog: { version: 1, recipes: [] },
  catalogHash: hash,
  runtime: null,
  diagnostic: null,
};
const review: EnvironmentReview = {
  reviewId: "review-a",
  scope: { projectId: "project", workspaceId: "workspace" },
  action: "create",
  recipeId: "recipe",
  recipeName: "Recipe",
  recipeHash: hash,
  catalogHash: hash,
  runtimeRevision: 0,
  command: { file: "node", args: ["create.cjs"], timeoutSeconds: 30 },
  expiresAt: Date.now() + 300000,
};
function setup() {
  const request = vi
    .fn<(scope: unknown, command: unknown) => Promise<EnvironmentData>>()
    .mockResolvedValue(snapshot);
  const openConnection = vi.fn();
  const model = new WorkspaceEnvironmentsModel({
    scope: review.scope,
    client: { request },
    openConnection,
    operationId: () => "stable-operation",
  });
  return { model, request, openConnection };
}

describe("workspace environment draft and recovery model", () => {
  test("preserves invalid/partial edits through refresh and never submits a prior valid value", async () => {
    const f = setup();
    await f.model.refresh();
    f.model.setDraft('{"version":');
    await f.model.refresh();
    expect(f.model.getSnapshot().draft.text).toBe('{"version":');
    f.request.mockClear();
    await f.model.save();
    expect(f.request).not.toHaveBeenCalled();
    expect(f.model.getSnapshot().draft.error).toContain("valid recipe JSON");
  });

  test("preserves a draft typed during save and exposes the correct old revision for recovery", async () => {
    const f = setup();
    await f.model.refresh();
    f.model.setDraft(snapshot.contents + " ");
    let resolve!: (value: EnvironmentData) => void;
    f.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const saving = f.model.save();
    f.model.setDraft(snapshot.contents + "  ");
    resolve({ ...snapshot, catalogHash: "b".repeat(64) });
    await saving;
    expect(f.model.getSnapshot().draft.text).toBe(snapshot.contents + "  ");
    expect(f.model.getSnapshot().draft.dirty).toBe(true);
    expect(f.model.getSnapshot().draft.baseHash).toBe(hash);
  });

  test.each(["reply", "error"] as const)(
    "an obsolete refresh %s cannot mark a newer foreground snapshot failed",
    async (completion) => {
      const f = setup();
      let resolve!: (value: EnvironmentData) => void;
      let reject!: (reason: unknown) => void;
      f.request.mockImplementationOnce(
        () =>
          new Promise((complete, fail) => {
            resolve = complete;
            reject = fail;
          }),
      );
      const obsolete = f.model.refresh();
      expect(f.model.getSnapshot().pending).toBe("list");
      f.model.detachPorts();
      f.model.setAvailability(false, false);
      f.model.bindPorts({ client: { request: f.request }, openConnection: f.openConnection });
      const newer: EnvironmentSnapshot = {
        ...snapshot,
        contents: '{ "version": 1, "recipes": [] }',
        catalogHash: "b".repeat(64),
      };
      f.request.mockResolvedValueOnce(newer);
      f.model.setAvailability(true, true);
      await vi.waitFor(() => {
        expect(f.model.getSnapshot().load.status).toBe("loaded");
        expect(f.model.getSnapshot().pending).toBeNull();
      });
      expect(f.request).toHaveBeenCalledTimes(2);
      expect(f.model.getSnapshot().load.snapshot).toBe(newer);
      const draft = '{"version":1,"recipes":[';
      f.model.setDraft(draft);
      const current = f.model.getSnapshot();

      if (completion === "reply") resolve(snapshot);
      else reject(new Error("Obsolete fixture transport failure"));
      await obsolete;

      expect(f.model.getSnapshot()).toBe(current);
      expect(f.model.getSnapshot().load.status).toBe("loaded");
      expect(f.model.getSnapshot().load.snapshot).toBe(newer);
      expect(f.model.getSnapshot().draft).toMatchObject({
        text: draft,
        baseHash: newer.catalogHash,
        dirty: true,
      });
      expect(f.model.getSnapshot().error).toBeNull();
      f.model.dispose();
    },
  );

  test("a current refresh failure remains visible while preserving the last snapshot and draft", async () => {
    const f = setup();
    await f.model.refresh();
    const draft = '{"version":';
    f.model.setDraft(draft);
    f.request.mockRejectedValueOnce({ code: "ENVIRONMENT_STORAGE" });
    await f.model.refresh();
    expect(f.model.getSnapshot().load.status).toBe("failed");
    expect(f.model.getSnapshot().load.snapshot).toBe(snapshot);
    expect(f.model.getSnapshot().draft.text).toBe(draft);
    expect(f.model.getSnapshot().error?.code).toBe("ENVIRONMENT_STORAGE");
    expect(f.model.getSnapshot().pending).toBeNull();
    f.model.dispose();
  });

  test("requires review and retains an unknown delivery without automatically repeating creation", async () => {
    const f = setup();
    await f.model.refresh();
    await f.model.execute();
    expect(f.request).toHaveBeenCalledTimes(1);
    f.request.mockResolvedValueOnce({ kind: "review", review });
    await f.model.review("create", "recipe");
    expect(f.request.mock.calls.at(-1)?.[1]).toMatchObject({ kind: "review" });
    f.request.mockRejectedValueOnce(new Error("SECRET_COMMAND_OUTPUT"));
    await f.model.execute();
    expect(f.request.mock.calls.at(-1)?.[1]).toEqual({
      kind: "execute",
      reviewId: "review-a",
      operationId: "stable-operation",
    });
    expect(f.model.getSnapshot().uncertainDelivery?.operationId).toBe("stable-operation");
    expect(JSON.stringify(f.model.getSnapshot())).not.toContain("SECRET_COMMAND_OUTPUT");
    await f.model.execute();
    expect(
      f.request.mock.calls.filter(
        ([, command]) => (command as { kind: string }).kind === "execute",
      ),
    ).toHaveLength(1);
  });

  test("discards stale host responses after disconnect/disposal and preserves the draft on reconnect", async () => {
    const f = setup();
    await f.model.refresh();
    f.model.setDraft("draft on computer A");
    let resolve!: (value: EnvironmentData) => void;
    f.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = f.model.refresh();
    f.model.setConnected(false);
    resolve({ ...snapshot, contents: "late response" });
    await pending;
    expect(f.model.getSnapshot().draft.text).toBe("draft on computer A");
    f.model.setConnected(true);
    await vi.waitFor(() => expect(f.model.getSnapshot().pending).toBeNull());
    expect(f.model.getSnapshot().draft.text).toBe("draft on computer A");
    f.model.dispose();
    f.model.setDraft("must not change");
    expect(f.model.getSnapshot().draft.text).toBe("draft on computer A");
  });

  test("never opens a connection from a hidden workspace or another scope", async () => {
    const f = setup();
    await f.model.refresh();
    let resolve!: (value: EnvironmentData) => void;
    f.request.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const pending = f.model.connect();
    f.model.setActive(false);
    resolve({
      kind: "connection",
      target: {
        scope: review.scope,
        runtimeId: "runtime-a",
        runtimeRevision: 1,
        connection: { type: "lyre", connectionId: "saved", projectRoot: "/workspace" },
      },
    });
    await pending;
    expect(f.openConnection).not.toHaveBeenCalled();
    f.model.setActive(true);
    await vi.waitFor(() => expect(f.model.getSnapshot().pending).toBeNull());
    f.request.mockResolvedValueOnce({
      kind: "connection",
      target: {
        scope: { ...review.scope, projectId: "other" },
        runtimeId: "runtime-b",
        runtimeRevision: 1,
        connection: { type: "lyre", connectionId: "saved-other", projectRoot: "/workspace" },
      },
    });
    await f.model.connect();
    expect(f.openConnection).not.toHaveBeenCalled();
  });

  test("explicit delivery retry reuses its operation ID and clears uncertainty on definitive host rejection", async () => {
    const f = setup();
    await f.model.refresh();
    f.request.mockResolvedValueOnce({ kind: "review", review });
    await f.model.review("create", "recipe");
    f.request.mockRejectedValueOnce(new Error("transport lost"));
    await f.model.execute();
    await f.model.refresh(); // No host runtime record; do not invent a new create operation.
    f.request.mockRejectedValueOnce({ code: "ENVIRONMENT_REVIEW_EXPIRED" });
    await f.model.retryDelivery();
    const deliveries = f.request.mock.calls.filter(
      ([, command]) => (command as { kind: string }).kind === "execute",
    );
    expect(deliveries).toHaveLength(2);
    expect(deliveries[0][1]).toEqual(deliveries[1][1]);
    expect(f.model.getSnapshot().uncertainDelivery).toBeNull();
    expect(f.model.getSnapshot().error?.code).toBe("ENVIRONMENT_REVIEW_EXPIRED");
  });
});
