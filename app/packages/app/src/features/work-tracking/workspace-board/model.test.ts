import { describe, expect, it, vi } from "vitest";
import {
  workspaceBoardDefaultColumns,
  type WorkspaceBoardAction,
  type WorkspaceBoardRequest,
  type WorkspaceBoardResult,
  type WorkspaceBoardSnapshot,
} from "@getpaseo/protocol/workspace-board";
import { createWorkspaceBoardModel } from "./model";
import { WORKSPACE_BOARD_UNASSIGNED_OPTION_ID, workspaceBoardStatusOptions } from "./options";

const snapshot = (
  revision: string,
  overrides: Partial<WorkspaceBoardSnapshot> = {},
): WorkspaceBoardSnapshot => ({
  version: 1,
  projectId: "project-a",
  revision,
  columns: workspaceBoardDefaultColumns(),
  cards: [],
  updatedAt: "2026-10-20T12:00:00.000Z",
  ...overrides,
});

function fixture(
  respond: (
    action: WorkspaceBoardAction,
    request: WorkspaceBoardRequest,
  ) => WorkspaceBoardResult | Promise<WorkspaceBoardResult>,
) {
  let sequence = 0;
  const requests: WorkspaceBoardRequest[] = [];
  const request = vi.fn(async (input: WorkspaceBoardRequest) => {
    requests.push(input);
    return respond(input.action, input);
  });
  const review = vi.fn(async () => true);
  const model = createWorkspaceBoardModel({
    request,
    supports: () => true,
    newRequestId: () => `request-${++sequence}`,
    review,
  });
  return { model, request, requests, review };
}

describe("workspace board client model", () => {
  it("loads a snapshot and applies a moved card only from the returned snapshot", async () => {
    const moved = snapshot("revision-1", {
      cards: [
        {
          workspaceId: "alpha",
          columnId: "in-progress",
          rank: 0,
          progressComment: "Started",
          updatedAt: "2026-10-20T12:00:00.000Z",
        },
      ],
    });
    const f = fixture((action) =>
      action.op === "snapshot"
        ? { kind: "snapshot", snapshot: snapshot("0") }
        : { kind: "updated", snapshot: moved, reassigned: 0 },
    );
    expect(await f.model.load("project-a")).toBe(true);
    expect(f.model.getState()).toMatchObject({ status: "ready", snapshot: { revision: "0" } });
    expect(await f.model.moveCard("alpha", "in-progress", 0, "Started")).toBe(true);
    expect(f.requests.at(-1)).toMatchObject({
      action: {
        op: "setCard",
        projectId: "project-a",
        expectedRevision: "0",
        workspaceId: "alpha",
        columnId: "in-progress",
        progressComment: "Started",
      },
    });
    expect(f.model.getState()).toMatchObject({
      snapshot: { revision: "revision-1", cards: [{ workspaceId: "alpha" }] },
    });
  });

  it("adopts a conflict snapshot while retaining the comment draft", async () => {
    const latest = snapshot("revision-2");
    const f = fixture((action) =>
      action.op === "snapshot"
        ? { kind: "snapshot", snapshot: snapshot("0") }
        : {
            kind: "error",
            code: "WORKSPACE_BOARD_CONFLICT",
            message: "This board changed.",
            snapshot: latest,
          },
    );
    await f.model.load("project-a");
    f.model.setCommentDraft("alpha", "Keep this draft");
    expect(await f.model.moveCard("alpha", "todo")).toBe(false);
    expect(f.model.getState()).toMatchObject({
      snapshot: { revision: "revision-2" },
      error: "This board changed.",
      errorCode: "WORKSPACE_BOARD_CONFLICT",
    });
    expect(f.model.getDraftState().commentDrafts.alpha).toBe("Keep this draft");
  });

  it("ignores a late response after the selected project changes", async () => {
    let resolveFirst!: (result: WorkspaceBoardResult) => void;
    const f = fixture((action) => {
      if (action.projectId === "project-a") {
        return new Promise<WorkspaceBoardResult>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return {
        kind: "snapshot",
        snapshot: snapshot("revision-b", { projectId: "project-b" }),
      };
    });
    const first = f.model.load("project-a");
    const second = f.model.load("project-b");
    await second;
    expect(f.model.getState()).toMatchObject({
      projectId: "project-b",
      snapshot: { projectId: "project-b" },
    });
    resolveFirst({ kind: "snapshot", snapshot: snapshot("revision-a") });
    await first;
    expect(f.model.getState()).toMatchObject({
      projectId: "project-b",
      snapshot: { projectId: "project-b" },
    });
  });

  it("does not erase a newer progress edit when an older save succeeds", async () => {
    let resolveSave!: (result: WorkspaceBoardResult) => void;
    const f = fixture((action) => {
      if (action.op === "snapshot") {
        return {
          kind: "snapshot",
          snapshot: snapshot("revision-1", {
            cards: [
              {
                workspaceId: "alpha",
                columnId: "todo",
                rank: 0,
                progressComment: "Old",
                updatedAt: "2026-10-20T12:00:00.000Z",
              },
            ],
          }),
        };
      }
      return new Promise<WorkspaceBoardResult>((resolve) => {
        resolveSave = resolve;
      });
    });
    await f.model.load("project-a");
    f.model.setCommentDraft("alpha", "Older text");
    const saving = f.model.saveComment("alpha");
    f.model.setCommentDraft("alpha", "Newer text");
    resolveSave({
      kind: "updated",
      snapshot: snapshot("revision-2", {
        cards: [
          {
            workspaceId: "alpha",
            columnId: "todo",
            rank: 0,
            progressComment: "Older text",
            updatedAt: "2026-10-20T12:00:00.000Z",
          },
        ],
      }),
      reassigned: 0,
    });
    expect(await saving).toBe(true);
    expect(f.model.getDraftState().commentDrafts.alpha).toBe("Newer text");
  });

  it("keeps the Unassigned UI option distinct from a user-authored Unassigned status", () => {
    const options = workspaceBoardStatusOptions([
      { id: "unassigned", name: "Unassigned", color: "neutral" },
    ]);
    expect(options).toEqual([
      { id: WORKSPACE_BOARD_UNASSIGNED_OPTION_ID, value: "", label: "Unassigned" },
      { id: "unassigned", value: "unassigned", label: "Unassigned" },
    ]);
  });

  it("reports unavailable without issuing requests when the host lacks the feature", async () => {
    const request = vi.fn();
    const model = createWorkspaceBoardModel({
      request,
      supports: () => false,
      newRequestId: () => "request",
    });
    expect(await model.load("project-a")).toBe(false);
    expect(model.getState().status).toBe("unavailable");
    expect(request).not.toHaveBeenCalled();
  });

  it("sends includeCardActivity only when the host advertises it and keeps the activity", async () => {
    const withActivity = snapshot("r1", {
      cardActivity: [{ workspaceId: "alpha", state: "unavailable" }],
    });
    for (const advertised of [false, true]) {
      const requests: WorkspaceBoardRequest[] = [];
      const model = createWorkspaceBoardModel({
        request: async (input) => {
          requests.push(input);
          return { kind: "snapshot", snapshot: withActivity };
        },
        supports: () => true,
        supportsCardActivity: () => advertised,
        newRequestId: () => "request",
      });
      await model.load("project-a");
      expect(requests[0]?.action).toMatchObject({ op: "snapshot" });
      expect("includeCardActivity" in (requests[0]?.action ?? {})).toBe(advertised);
      expect(model.getState().snapshot?.cardActivity).toEqual(withActivity.cardActivity);
    }
  });

  it("supports the graph presentation without touching columns or cards", () => {
    const { model } = fixture(() => ({ kind: "snapshot", snapshot: snapshot("r1") }));
    model.setPresentation("graph");
    expect(model.getState().presentation).toBe("graph");
  });
});
