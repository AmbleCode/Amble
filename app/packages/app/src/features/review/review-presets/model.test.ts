import { expect, test, vi } from "vitest";
import { openReviewPresets, newReviewPreset, type ProjectReviewClient } from "./model";
import type {
  ProjectReviewResult,
  ReviewPreview,
  ReviewCheckReceipt,
} from "@getpaseo/protocol/project-review";
const preset = newReviewPreset("review");
const policy = { kind: "worktree" as const, revision: "saved", commit: null, ref: null };
const loaded: ProjectReviewResult = {
  policy,
  document: { owner: "amble-review-presets", version: 1, presets: [preset] },
};
const preview: ReviewPreview = {
  presetId: preset.id,
  presetVersion: 1,
  policy,
  text: "Exact reviewed policy",
  digest: "a".repeat(64),
  files: [],
  checks: [],
};
function setup() {
  const request = vi.fn<ProjectReviewClient["projectReview"]>(async ({ input }) => {
    if (input.action === "preview") return { preview };
    return loaded;
  });
  const client = { projectReview: request };
  const model = openReviewPresets("checkout", "worktree");
  const scope = { client, workspaceId: "workspace", active: true };
  model.configure(scope);
  return { model, client, request, scope };
}
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
test("saving is explicit, versions changed presets and keeps exact unsent preview", async () => {
  const { model, request } = setup();
  await model.load();
  model.edit({ instructions: "Reviewed new policy" });
  expect(request).toHaveBeenCalledTimes(1);
  await model.preview();
  expect(request).toHaveBeenCalledTimes(1);
  request.mockImplementationOnce(async ({ input }) => {
    expect(input).toMatchObject({
      action: "save",
      expectedRevision: "saved",
      document: { presets: [{ version: 2, instructions: "Reviewed new policy" }] },
    });
    return {
      ...loaded,
      document: {
        ...loaded.document!,
        presets: [{ ...preset, version: 2, instructions: "Reviewed new policy" }],
      },
    };
  });
  await model.save();
  expect(model.getState().dirty).toBe(false);
  await model.preview();
  const use = vi.fn(async () => undefined);
  await model.use(use);
  expect(use).toHaveBeenCalledWith({ text: preview.text, files: [] });
});
test("drafts survive preset selection and reload refuses unsaved replacement", async () => {
  const { model, request } = setup();
  await model.load();
  model.edit({ title: "Keep this edit" });
  model.create();
  model.select("review");
  expect(model.getState().drafts.review.title).toBe("Keep this edit");
  await model.load();
  expect(request).toHaveBeenCalledTimes(1);
  expect(model.getState().error).toBe("PROJECT_REVIEW_UNSAVED_EDITS");
  await model.discardAndReload();
  expect(model.getState().drafts.review.title).toBe(preset.title);
});
test("partial invalid checks cannot submit previous valid checks", async () => {
  const { model, request } = setup();
  await model.load();
  model.edit({ checks: [{ kind: "lint", scriptName: "" }] });
  await model.save();
  expect(request).toHaveBeenCalledTimes(1);
  expect(model.getState().dirty).toBe(true);
  expect(model.getState().error).toBe("PROJECT_REVIEW_INVALID_INPUT");
});
test("removal of the final preset saves an explicit empty document", async () => {
  const { model, request } = setup();
  await model.load();
  model.remove();
  await model.save();
  expect(request.mock.calls.at(-1)?.[0].input).toMatchObject({
    action: "save",
    document: { presets: [] },
  });
});
test("changed reference digest and denied preview both refuse draft insertion", async () => {
  const { model, request } = setup();
  await model.load();
  await model.preview();
  const use = vi.fn(async () => undefined);
  request.mockResolvedValueOnce({ preview: { ...preview, digest: "b".repeat(64) } });
  await model.use(use);
  expect(use).not.toHaveBeenCalled();
  request.mockRejectedValueOnce(new Error("PROJECT_REVIEW_DENIED"));
  await model.use(use);
  expect(use).not.toHaveBeenCalled();
});
for (const swap of ["client", "workspace", "hidden"] as const)
  test(`late preview after ${swap} replacement cannot append or erase edits`, async () => {
    const { model, request, scope } = setup();
    await model.load();
    await model.preview();
    const pending = deferred<ProjectReviewResult>();
    request.mockReturnValueOnce(pending.promise);
    const use = vi.fn(async () => undefined);
    const applying = model.use(use);
    let replacement = { ...scope };
    if (swap === "client") replacement = { ...scope, client: { projectReview: request } };
    if (swap === "workspace") replacement = { ...scope, workspaceId: "other" };
    if (swap === "hidden") replacement = { ...scope, active: false };
    model.configure(replacement);
    pending.resolve({ preview });
    await applying;
    expect(use).not.toHaveBeenCalled();
    expect(model.getState().busy).toBe(false);
  });
test("a rejected old save cannot replace a reconnected scope's feedback or discard drafts", async () => {
  const { model, request, scope } = setup();
  await model.load();
  model.edit({ title: "Draft survives" });
  const pending = deferred<ProjectReviewResult>();
  request.mockReturnValueOnce(pending.promise);
  const saving = model.save();
  model.configure({ ...scope, client: { projectReview: request } });
  pending.reject(new Error("PROJECT_REVIEW_DENIED"));
  await saving;
  expect(model.getState().drafts.review.title).toBe("Draft survives");
  expect(model.getState().dirty).toBe(true);
  expect(model.getState().error).toBe(null);
});
test.each(["passed", "running"] as const)(
  "client replacement degrades retained %s evidence to unknown",
  async (status) => {
    const { model, request, scope } = setup();
    await model.load();
    await model.preview();
    const receipt: ReviewCheckReceipt = {
      runId: "11111111-1111-4111-8111-111111111111",
      presetId: "review",
      presetVersion: 1,
      policy,
      kind: "lint",
      scriptName: "lint",
      executionId: "22222222-2222-4222-8222-222222222222",
      terminalId: "terminal",
      status,
      startedAt: 1,
      finishedAt: 2,
      exitCode: 0,
      before: null,
      after: null,
      freshness: "current",
      checkedAt: new Date().toISOString(),
    };
    request.mockResolvedValueOnce({ receipt });
    await model.start("lint");
    request.mockRejectedValueOnce(new Error("PROJECT_REVIEW_RECEIPT_UNAVAILABLE"));
    await model.refreshReceipt(receipt.runId);
    expect(model.getState().receipts[0]?.status).toBe(status === "running" ? "unknown" : "passed");
    expect(model.getState().receipts[0]?.freshness).toBe("unknown");
    model.configure({ ...scope, client: { projectReview: request } });
    expect(model.getState().receipts[0]?.freshness).toBe("unknown");
    expect(model.getState().receipts[0]?.status).toBe(status === "running" ? "unknown" : "passed");
  },
);

test("an incomplete save response cannot discard the proposed edits", async () => {
  const { model, request } = setup();
  await model.load();
  model.edit({ title: "Keep proposal" });
  request.mockResolvedValueOnce({});
  await model.save();
  expect(model.getState().dirty).toBe(true);
  expect(model.getState().drafts.review.title).toBe("Keep proposal");
});

test("selected draft owner replacement fences pending revalidation without losing edits", async () => {
  const { model, request, scope } = setup();
  await model.load();
  await model.preview();
  const pending = deferred<ProjectReviewResult>();
  request.mockReturnValueOnce(pending.promise);
  const use = vi.fn(async () => undefined);
  const applying = model.use(use);
  model.configure({ ...scope, draftOwner: {} });
  pending.resolve({ preview });
  await applying;
  expect(use).not.toHaveBeenCalled();
  expect(model.getState().applied).toBe(false);
  expect(model.getState().drafts.review).toEqual(preset);
});
