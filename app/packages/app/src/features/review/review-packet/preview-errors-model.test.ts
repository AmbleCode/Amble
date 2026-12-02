import { expect, it, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  attachPreviewErrorEvidence,
  getWorkspacePreviewErrorEvidence,
} from "@/features/app-development/preview-error-evidence";
import { captureReview, createReviewCapture, type ReviewScope, type ReviewClient } from "./model";
import { captureReviewPreviewErrors, previewErrorDraft } from "./preview-errors-model";
import { buildReviewArchive } from "./archive";

let sequence = 0;
function fixture() {
  const scope: ReviewScope = {
    serverId: `review-console-${sequence++}`,
    workspaceId: "workspace",
    cwd: "C:/approved/project",
    project: "Timer",
    computer: "Studio",
  };
  const client = {
    getCheckoutStatus: vi.fn(async () => ({ isGit: true, currentBranch: "main", error: null })),
    getCheckoutDiff: vi.fn(async () => ({ files: [], error: null })),
    verifyWorkspaceScripts: vi.fn(async () => ({ scripts: [], error: null })),
  } as unknown as ReviewClient;
  return { scope, client };
}
function collect(scope: ReviewScope, browserId = "private-browser-token") {
  const guest = new EventTarget();
  const state = {
    presented: true,
    url: "http://localhost:5173",
    privateRemote: false,
    projectBound: true,
  };
  const collector = attachPreviewErrorEvidence(
    guest,
    { ...scope, browserId },
    () => state,
    () => 1000,
  );
  const emit = () =>
    guest.dispatchEvent(
      Object.assign(new Event("console-message"), {
        level: 3,
        message:
          "TypeError: Cannot read properties of undefined sk-live-private-secret C:/private/credentials.env",
        line: 27,
        sourceId: "C:/private/credentials.env",
      }),
    );
  return { collector, state, emit };
}
it("uses actual public collector records through exact workspace capture and readable safe exports", async () => {
  const { scope, client } = fixture();
  const source = collect(scope);
  source.emit();
  source.state.presented = false;
  source.collector.refresh();
  const snapshot = await captureReview(client, scope);
  expect(snapshot.previewErrors?.sources[0]?.availability).toBe("paused");
  expect(snapshot.previewErrors?.sources[0]?.observations[0]?.message).toBe(
    "TypeError: Cannot read properties of a missing value. Details redacted.",
  );
  expect(snapshot.previewErrors?.assessment).toBe("observed-errors-only");
  const draft = previewErrorDraft(snapshot.previewErrors!);
  expect(draft).toContain("unsent draft");
  expect(draft).toContain("line 27");
  const archive = unzipSync(
    await buildReviewArchive({
      snapshot,
      notes: "Keep my notes",
      screenshots: [],
      readImage: vi.fn(),
      isActive: () => true,
    }),
  );
  const json = strFromU8(archive["review.json"]!),
    markdown = strFromU8(archive["review.md"]!);
  expect(JSON.parse(json).previewErrors.sources[0].availability).toBe("paused");
  expect(markdown).toContain("Local preview console observations");
  expect(markdown).toContain("Details redacted");
  expect(markdown).toContain("line 27");
  for (const text of [json, markdown, draft])
    expect(text).not.toMatch(/sk-live|credentials|private-browser|approved\/project/);
  source.collector.dispose();
});
it("isolates all workspace coordinates, keeps defensive copies and never treats missing errors as health", () => {
  const { scope } = fixture();
  const source = collect(scope);
  source.emit();
  const copied = getWorkspacePreviewErrorEvidence(scope);
  copied[0]!.observations[0]!.message = "altered";
  expect(getWorkspacePreviewErrorEvidence(scope)[0]!.observations[0]!.message).not.toBe("altered");
  for (const other of [
    { serverId: "other" },
    { workspaceId: "other" },
    { cwd: "C:/other/project" },
  ]) {
    const evidence = captureReviewPreviewErrors(
      { ...scope, ...other },
      new Date(1000).toISOString(),
    );
    expect(evidence.sources).toEqual([]);
    expect(evidence.assessment).toBe("observed-errors-only");
  }
  source.collector.dispose();
  const retained = captureReviewPreviewErrors(scope, new Date(1000).toISOString());
  expect(retained.sources[0]?.availability).toBe("unavailable");
  expect(retained.sources[0]?.reason).toBe("PREVIEW_ERROR_EVIDENCE_STOPPED");
  expect(retained.sources[0]?.observations).toHaveLength(1);
});
it("bounds source and observation totals with exact omitted and collector-dropped counts", () => {
  const { scope } = fixture();
  const sources = Array.from({ length: 10 }, (_, index) => collect(scope, `guest-${index}`));
  for (const source of sources) for (let event = 0; event < 25; event++) source.emit();
  const evidence = captureReviewPreviewErrors(scope, new Date(1000).toISOString());
  expect(evidence.sources).toHaveLength(8);
  expect(evidence.sources.flatMap((source) => source.observations)).toHaveLength(40);
  expect(evidence.omittedSources).toBe(2);
  expect(evidence.omittedObservations).toBe(160);
  expect(evidence.dropped).toBe(50);
  sources.forEach((source) => source.collector.dispose());
});
it("fences a late capture when Review hides and cannot revive old console observations", async () => {
  const { scope, client } = fixture();
  const source = collect(scope);
  source.emit();
  type CheckoutStatus = Awaited<ReturnType<ReviewClient["getCheckoutStatus"]>>;
  const status = await client.getCheckoutStatus(scope.cwd);
  let complete!: (value: CheckoutStatus) => void;
  vi.mocked(client.getCheckoutStatus).mockReturnValueOnce(
    new Promise<CheckoutStatus>((resolve) => {
      complete = resolve;
    }),
  );
  const capture = createReviewCapture(client, scope);
  const pending = capture.capture();
  capture.dispose();
  complete(status);
  expect(await pending).toBeNull();
  expect(await capture.capture()).toBeNull();
  source.collector.dispose();
});
