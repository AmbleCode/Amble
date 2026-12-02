import { describe, expect, it, vi } from "vitest";
import { captureReview, createReviewCapture, type ReviewClient, type ReviewScope } from "./model";

const scope: ReviewScope = {
  serverId: "server-work",
  project: "Timer",
  computer: "Work computer",
  cwd: "/approved/timer",
  workspaceId: "workspace-timer",
};
const status = { error: null, isGit: true, currentBranch: "main" };
function changedFile(path = "src/app.tsx") {
  return {
    path,
    additions: 2,
    deletions: 1,
    status: "modified",
    beforeContent: "private source contents",
    afterContent: "private new source contents",
  };
}
function service(name: string, code?: string, httpStatus?: number) {
  return {
    type: "service",
    scriptName: name,
    lifecycle: "running",
    ...(code ? { verification: { code, httpStatus } } : {}),
  };
}
function fixture() {
  const getCheckoutStatus = vi.fn(async () => status);
  const getCheckoutDiff = vi.fn(async () => ({
    error: null as string | null,
    files: [changedFile()],
    diffTooLarge: false,
  }));
  const verifyWorkspaceScripts = vi.fn(async () => ({
    error: null as string | null,
    scripts: [service("app", "PREVIEW_HTTP_ERROR", 503)],
  }));
  const client = {
    getCheckoutStatus,
    getCheckoutDiff,
    verifyWorkspaceScripts,
  } as unknown as ReviewClient;
  return { client, getCheckoutStatus, getCheckoutDiff, verifyWorkspaceScripts };
}

describe("review capture evidence", () => {
  it("uses existing scoped readers and preserves a failed HTTP check without source, URLs or invitations", async () => {
    const { client, getCheckoutStatus, getCheckoutDiff, verifyWorkspaceScripts } = fixture();
    const result = await captureReview(client, scope);
    expect(getCheckoutStatus).toHaveBeenCalledExactlyOnceWith(scope.cwd);
    expect(getCheckoutDiff).toHaveBeenCalledExactlyOnceWith(scope.cwd, { mode: "uncommitted" });
    expect(verifyWorkspaceScripts).toHaveBeenCalledExactlyOnceWith(scope.workspaceId);
    expect(result.branch).toBe("main");
    expect(Number.isFinite(Date.parse(result.capturedAt))).toBe(true);
    expect(result.checks).toEqual([
      { name: "app", lifecycle: "running", code: "PREVIEW_HTTP_ERROR", httpStatus: 503 },
    ]);
    expect(result.files).toEqual([
      { path: "src/app.tsx", additions: 2, deletions: 1, status: "modified" },
    ]);
    expect(result.unavailable).toEqual([]);
    expect(result.limits).toContain("No console observations does not verify app health");
    expect(JSON.stringify(result)).not.toContain("private source");
    expect(result).not.toHaveProperty("invitation");
    expect(result).not.toHaveProperty("accessToken");
  });

  it("does not substitute running lifecycle for a reported preview check on older hosts", async () => {
    const { client, verifyWorkspaceScripts } = fixture();
    verifyWorkspaceScripts.mockResolvedValueOnce({
      error: null,
      scripts: [service("app"), { ...service("tests", "PREVIEW_HTTP_OK", 200), type: "script" }],
    });
    const result = await captureReview(client, scope);
    expect(result.checks).toEqual([
      { name: "app", lifecycle: "running", code: "HOST_CHECK_NOT_REPORTED" },
    ]);
  });

  it("records independently unavailable fields without leaking host errors or discarding useful file evidence", async () => {
    const { client, getCheckoutStatus, verifyWorkspaceScripts } = fixture();
    getCheckoutStatus.mockRejectedValueOnce(new Error("/private/home/credential.txt: forbidden"));
    verifyWorkspaceScripts.mockResolvedValueOnce({ error: "private auth token", scripts: [] });
    const result = await captureReview(client, scope);
    expect(result.unavailable).toEqual([
      "CHECKOUT_STATUS_UNAVAILABLE",
      "PREVIEW_CHECKS_UNAVAILABLE",
    ]);
    expect(result.files).toHaveLength(1);
    expect(result.checks).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("credential");
    expect(JSON.stringify(result)).not.toContain("auth token");
  });

  it("marks a failed changed-file read as unavailable", async () => {
    const { client, getCheckoutDiff } = fixture();
    getCheckoutDiff.mockResolvedValueOnce({
      error: "request denied",
      files: [],
      diffTooLarge: false,
    });
    const result = await captureReview(client, scope);
    expect(result.unavailable).toContain("CHANGED_FILES_UNAVAILABLE");
    expect(result.files).toEqual([]);
    expect(result.checks[0]?.code).toBe("PREVIEW_HTTP_ERROR");
  });

  it("excludes out-of-project paths and discloses file limits/truncated host diffs", async () => {
    const { client, getCheckoutDiff } = fixture();
    const files = Array.from({ length: 253 }, (_, index) => changedFile(`src/file-${index}.ts`));
    files.push(
      changedFile("/private/file.ts"),
      changedFile("C:\\private\\file.ts"),
      changedFile("../../private/file.ts"),
      changedFile("src\\..\\private.ts"),
      changedFile("x".repeat(1025)),
    );
    getCheckoutDiff.mockResolvedValueOnce({ error: null, files, diffTooLarge: true });
    const result = await captureReview(client, scope);
    expect(result.files).toHaveLength(250);
    expect(result.omittedFiles).toBe(8);
    expect(result.unavailable).toContain("DIFF_TRUNCATED");
    expect(result.files.every((file) => file.path.startsWith("src/"))).toBe(true);
  });

  it("discloses omitted preview checks instead of presenting a capped list as complete", async () => {
    const { client, verifyWorkspaceScripts } = fixture();
    const scripts = Array.from({ length: 103 }, (_, index) =>
      service(`preview-${index}`, "PREVIEW_HTTP_OK", 200),
    );
    scripts.push({ ...service("task"), type: "script" });
    verifyWorkspaceScripts.mockResolvedValueOnce({ error: null, scripts });
    const result = await captureReview(client, scope);
    expect(result.checks).toHaveLength(100);
    expect(result.omittedChecks).toBe(3);
  });
});

describe("review capture ownership", () => {
  it("deduplicates the same active capture and makes disposed capture inert", async () => {
    const { client, getCheckoutStatus } = fixture();
    const capture = createReviewCapture(client, scope);
    const first = capture.capture();
    expect(capture.capture()).toBe(first);
    expect(await first).not.toBeNull();
    expect(getCheckoutStatus).toHaveBeenCalledOnce();
    capture.dispose();
    expect(await capture.capture()).toBeNull();
    expect(getCheckoutStatus).toHaveBeenCalledOnce();
  });

  it("does not revive a pre-dispose capture or let its completion clear the replacement request", async () => {
    const { client, getCheckoutStatus } = fixture();
    let finishOld!: (value: typeof status) => void;
    let finishNew!: (value: typeof status) => void;
    getCheckoutStatus.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    );
    getCheckoutStatus.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishNew = resolve;
        }),
    );
    const capture = createReviewCapture(client, scope);
    const old = capture.capture();
    capture.dispose();
    capture.activate();
    const replacement = capture.capture();
    expect(replacement).not.toBe(old);
    expect(getCheckoutStatus).toHaveBeenCalledTimes(2);
    finishOld({ ...status, currentBranch: "old-branch" });
    expect(await old).toBeNull();
    expect(capture.capture()).toBe(replacement);
    finishNew({ ...status, currentBranch: "current-branch" });
    expect((await replacement)?.branch).toBe("current-branch");
  });

  it("supports React effect replay before a real explicit capture", async () => {
    const { client, getCheckoutStatus } = fixture();
    const capture = createReviewCapture(client, scope);
    capture.dispose();
    capture.activate();
    expect((await capture.capture())?.project).toBe("Timer");
    expect(getCheckoutStatus).toHaveBeenCalledOnce();
  });
});
