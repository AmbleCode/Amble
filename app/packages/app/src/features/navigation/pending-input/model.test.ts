import { describe, expect, it, vi } from "vitest";
import type { PendingPermission } from "@/types/shared";
import {
  createPendingInputModel,
  getPendingInputModel,
  isCurrentPendingInput,
  isRegisteredPendingInputModel,
  pendingInputIdentity,
  reconcilePendingInputModels,
  selectPendingInputs,
} from "./model";

function permission(agentId = "parent", requestId = "question"): PendingPermission {
  return {
    key: `${agentId}:${requestId}`,
    agentId,
    request: {
      id: requestId,
      provider: "claude",
      name: "AskUserQuestion",
      kind: "question",
      input: { questions: [{ question: "Which approach?", header: "Approach", options: [] }] },
    },
  };
}

describe("persistent pending input", () => {
  it("retains answers and current question across equivalent snapshots and child completion", () => {
    const request = permission();
    const model = getPendingInputModel("retention-host", request);
    model.update({
      otherTexts: { 0: "Keep my draft" },
      selections: { 1: new Set([2]) },
      activeQuestionIndex: 1,
    });
    const pending = new Map([
      [request.key, request],
      ["other", permission("child", "approval")],
    ]);
    pending.delete("other"); // Another child completes; original input remains canonical.
    reconcilePendingInputModels("retention-host", pending);
    const remounted = getPendingInputModel("retention-host", structuredClone(request));
    expect(remounted).toBe(model);
    expect(remounted.getState()).toMatchObject({
      otherTexts: { 0: "Keep my draft" },
      activeQuestionIndex: 1,
      response: "idle",
    });
    expect(remounted.getState().selections[1]).toEqual(new Set([2]));
    expect(selectPendingInputs(pending, ["parent"])).toEqual([request]);
  });

  it("isolates host, agent, request ID and replacement request content", () => {
    const request = permission();
    const model = getPendingInputModel("isolation-host", request);
    model.update({ otherTexts: { 0: "private answer" } });
    for (const [host, other] of [
      ["another-host", request],
      ["isolation-host", permission("child")],
      ["isolation-host", permission("parent", "second")],
      ["isolation-host", { ...request, request: { ...request.request, input: { questions: [] } } }],
    ] as const) {
      expect(getPendingInputModel(host, other)).not.toBe(model);
      expect(getPendingInputModel(host, other).getState().otherTexts).toEqual({});
    }
    expect(pendingInputIdentity("h", request)).toBe(
      pendingInputIdentity("h", {
        ...request,
        request: { input: request.request.input, ...request.request },
      }),
    );
  });

  it("derives pending state solely from canonical scoped requests", () => {
    const question = permission();
    const child = permission("child", "approve");
    const outsider = permission("other-project");
    const pending = new Map([question, child, outsider].map((entry) => [entry.key, entry]));
    expect(selectPendingInputs(pending, ["parent", "child"])).toEqual([question, child]);
    expect(selectPendingInputs(undefined, ["parent"])).toEqual([]);
    expect(isCurrentPendingInput("h", question, pending)).toBe(true);
    pending.delete(question.key);
    expect(isCurrentPendingInput("h", question, pending)).toBe(false);
    expect(selectPendingInputs(pending, ["parent", "child"])).toEqual([child]);
  });

  it("duplicate submissions cannot acknowledge a response already in flight", async () => {
    const model = createPendingInputModel();
    model.update({ otherTexts: { 0: "retained answer" } });
    let finish!: () => void;
    const send = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const result = model.respond({ isCurrent: () => true, send, response: { behavior: "allow" } });
    expect(
      await model.respond({ isCurrent: () => true, send, response: { behavior: "allow" } }),
    ).toBe("busy");
    expect(send).toHaveBeenCalledTimes(1);
    expect(model.getState()).toMatchObject({
      response: "sending",
      otherTexts: { 0: "retained answer" },
    });
    finish();
    expect(await result).toBe("sent");
    expect(model.getState().response).toBe("awaiting-host");
  });

  it("rejects resolved/revoked/replaced requests before dispatch", async () => {
    const request = permission();
    const model = createPendingInputModel();
    const send = vi.fn(async () => undefined);
    const pending = new Map([
      [request.key, { ...request, request: { ...request.request, name: "Replacement" } }],
    ]);
    expect(
      await model.respond({
        isCurrent: () => isCurrentPendingInput("h", request, pending),
        send,
        response: { behavior: "allow" },
      }),
    ).toBe("stale");
    expect(send).not.toHaveBeenCalled();
    expect(model.getState().response).toBe("idle");
  });

  it("serializes responses from parallel cards and retains drafts on failure", async () => {
    const model = createPendingInputModel();
    model.update({ otherTexts: { 0: "retry answer" } });
    let reject!: (error: Error) => void;
    const send = vi.fn(
      () =>
        new Promise<void>((_resolve, fail) => {
          reject = fail;
        }),
    );
    const input = { isCurrent: () => true, send, response: { behavior: "allow" as const } };
    const first = model.respond(input);
    expect(await model.respond(input)).toBe("busy");
    expect(send).toHaveBeenCalledTimes(1);
    reject(new Error("provider response failed"));
    expect(await first).toBe("failed");
    expect(model.getState()).toMatchObject({
      response: "failed",
      otherTexts: { 0: "retry answer" },
    });
    expect(await model.respond({ ...input, send: async () => undefined })).toBe("sent");
    expect(model.getState().response).toBe("awaiting-host");
    expect(await model.respond(input)).toBe("busy");
  });

  it.each(["resolve", "reject"] as const)(
    "retires a late %s without changing a replacement request",
    async (outcome) => {
      const request = permission();
      const host = `late-${outcome}`;
      const old = getPendingInputModel(host, request);
      let finish!: () => void;
      const pending = new Map([[request.key, request]]);
      const sent = old.respond({
        isCurrent: () =>
          isCurrentPendingInput(host, request, pending) &&
          isRegisteredPendingInputModel(host, request, old),
        send: () =>
          new Promise<void>((resolve, reject) => {
            finish = outcome === "resolve" ? resolve : () => reject(new Error("late"));
          }),
        response: { behavior: "deny" },
      });
      pending.clear();
      reconcilePendingInputModels(host, pending);
      const replacement = getPendingInputModel(host, request);
      replacement.update({ otherTexts: { 0: "new draft" } });
      pending.set(request.key, request);
      finish();
      expect(await sent).toBe("stale");
      expect(replacement.getState()).toMatchObject({
        response: "idle",
        otherTexts: { 0: "new draft" },
      });
    },
  );
});
