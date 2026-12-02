import { Buffer } from "buffer";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import type { AttachmentMetadata } from "@/attachments/types";
import { buildReviewArchive, REVIEW_MAX_IMAGE_BYTES } from "./archive";
import type { ReviewScreenshot, ReviewSnapshot } from "./model";
import { verificationFixture } from "@/features/verification/verification-runs/testing";

const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
const jpeg = Uint8Array.from([255, 216, 255, 224, 0, 0]);
const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
function snapshot(): ReviewSnapshot {
  return {
    schemaVersion: 1,
    project: "Timer",
    computer: "Work computer",
    capturedAt: "2026-10-01T20:00:00Z",
    branch: "main",
    checks: [{ name: "app", lifecycle: "running", code: "PREVIEW_HTTP_ERROR", httpStatus: 503 }],
    files: [{ path: "src/app.tsx", additions: 2, deletions: 1, status: "modified" }],
    unavailable: ["DIFF_TRUNCATED"],
    omittedFiles: 3,
    omittedChecks: 2,
    limits:
      "HTTP preview checks only. Project tests and browser-side errors were not checked. No access invitation is included.",
  };
}
function metadata(overrides: Partial<AttachmentMetadata> = {}): AttachmentMetadata {
  return {
    id: "image-1",
    mimeType: "image/png",
    storageType: "web-indexeddb",
    storageKey: "stored-image",
    byteSize: png.length,
    createdAt: 1_000,
    ...overrides,
  };
}
function image(overrides: Partial<ReviewScreenshot> = {}): ReviewScreenshot {
  return {
    id: "image-1",
    label: "Preview screenshot",
    metadata: metadata(),
    capturedAt: 1_000,
    ...overrides,
  };
}
function input() {
  return {
    snapshot: snapshot(),
    notes: "Check keyboard navigation.",
    screenshots: [] as readonly ReviewScreenshot[],
    readImage: vi.fn(async (_metadata: AttachmentMetadata) => base64(png)),
    isActive: () => true,
  };
}

describe("bounded review archive", () => {
  it("preserves selected-file scope in both exported formats without relabeling a direct CLI run as npm test", async () => {
    const options = input();
    const result = {
      ...verificationFixture(4).result!,
      reporter: "playwright-json" as const,
      selection: "tests/checkout.spec.ts",
    };
    options.snapshot.testEvidence = { result, freshness: "unknown", checkedAt: null };
    const archive = unzipSync(await buildReviewArchive(options));
    const packet = JSON.parse(strFromU8(archive["review.json"]!));
    expect(packet.testEvidence.result.selection).toBe("tests/checkout.spec.ts");
    const text = strFromU8(archive["review.md"]!);
    expect(text).toContain("Recorded check: tests/checkout.spec.ts");
    expect(text).toContain("Command: project-local Playwright (selected file)");
    expect(text).not.toContain("Command: npm test");
    options.snapshot.testEvidence = {
      result: { ...verificationFixture(4).result!, reporter: "npm-exit" },
      freshness: "unknown",
      checkedAt: null,
    };
    const ordinary = unzipSync(await buildReviewArchive(options));
    expect(strFromU8(ordinary["review.md"]!)).toContain("Command: npm test; reporter: npm-exit");
  });

  it("creates a self-contained ZIP with selected images and honest checks, without source/storage keys or invitations", async () => {
    const options = input();
    options.screenshots = [
      image({ label: "../../../private/file.png", annotation: "Keep the input label visible" }),
      image({
        id: "inline",
        metadata: undefined,
        dataUri: `data:image/jpeg;base64,${base64(jpeg)}`,
        capturedAt: undefined,
      }),
    ];
    const archive = unzipSync(await buildReviewArchive(options));
    expect(Object.keys(archive).sort()).toEqual([
      "review.json",
      "review.md",
      "screenshots/1.png",
      "screenshots/2.jpg",
    ]);
    expect(archive["screenshots/1.png"]).toEqual(png);
    expect(archive["screenshots/2.jpg"]).toEqual(jpeg);
    const packet = JSON.parse(strFromU8(archive["review.json"]));
    expect(packet.checks[0]).toMatchObject({ code: "PREVIEW_HTTP_ERROR", httpStatus: 503 });
    expect(packet.omittedChecks).toBe(2);
    expect(packet.screenshots[0]).toMatchObject({
      file: "screenshots/1.png",
      annotation: "Keep the input label visible",
      capturedAt: 1_000,
    });
    expect(packet.notes).toBe(options.notes);
    expect(JSON.stringify(packet)).not.toContain("stored-image");
    expect(JSON.stringify(packet)).not.toContain("storageKey");
    expect(JSON.stringify(packet)).not.toContain("beforeContent");
    expect(packet).not.toHaveProperty("invitation");
    const markdown = strFromU8(archive["review.md"]);
    expect(markdown).toContain("PREVIEW_HTTP_ERROR (HTTP 503)");
    expect(markdown).toContain("Omitted files: 3");
    expect(markdown).toContain("Omitted checks: 2");
    expect(markdown).toContain("Project tests and browser-side errors were not checked");
    expect(options.readImage).toHaveBeenCalledExactlyOnceWith(options.screenshots[0]!.metadata);
  });

  it("does not read any screenshot when none were explicitly selected", async () => {
    const options = input();
    const archive = unzipSync(await buildReviewArchive(options));
    expect(Object.keys(archive).sort()).toEqual(["review.json", "review.md"]);
    expect(options.readImage).not.toHaveBeenCalled();
  });

  it("rejects excess selections and notes before image reads", async () => {
    const options = input();
    await expect(
      buildReviewArchive({ ...options, screenshots: Array.from({ length: 9 }, () => image()) }),
    ).rejects.toThrow("REVIEW_LIMIT");
    await expect(
      buildReviewArchive({ ...options, notes: "a".repeat(8_001), screenshots: [image()] }),
    ).rejects.toThrow("REVIEW_LIMIT");
    expect(options.readImage).not.toHaveBeenCalled();
  });

  it.each([undefined, null, 0, -1, Number.NaN, 1.5, REVIEW_MAX_IMAGE_BYTES + 1])(
    "refuses invalid/oversize metadata size %s before reading",
    async (byteSize) => {
      const options = input();
      await expect(
        buildReviewArchive({
          ...options,
          screenshots: [image({ metadata: metadata({ byteSize }) })],
        }),
      ).rejects.toThrow("REVIEW_IMAGE_LIMIT");
      expect(options.readImage).not.toHaveBeenCalled();
    },
  );

  it("rejects unsupported images and corrupt bytes instead of claiming an exported screenshot", async () => {
    const options = input();
    await expect(
      buildReviewArchive({
        ...options,
        screenshots: [image({ metadata: metadata({ mimeType: "image/svg+xml" }) })],
      }),
    ).rejects.toThrow("REVIEW_IMAGE_FORMAT");
    expect(options.readImage).not.toHaveBeenCalled();
    options.readImage.mockResolvedValueOnce(base64(jpeg));
    await expect(buildReviewArchive({ ...options, screenshots: [image()] })).rejects.toThrow(
      "REVIEW_IMAGE_FORMAT",
    );
    await expect(
      buildReviewArchive({
        ...options,
        screenshots: [image({ metadata: undefined, dataUri: "data:image/png;base64,not base64!" })],
      }),
    ).rejects.toThrow("REVIEW_IMAGE_FORMAT");
  });

  it("checks the returned bytes independently of advertised attachment size", async () => {
    const options = input();
    options.readImage.mockResolvedValueOnce(
      "a".repeat(Math.ceil(REVIEW_MAX_IMAGE_BYTES / 3) * 4 + 1),
    );
    await expect(buildReviewArchive({ ...options, screenshots: [image()] })).rejects.toThrow(
      "REVIEW_IMAGE_LIMIT",
    );
    expect(options.readImage).toHaveBeenCalledOnce();
  });

  it("enforces the combined image budget before reading the image that exceeds it", async () => {
    const options = input();
    const largePng = new Uint8Array(6_000_001);
    largePng.set(png);
    options.readImage.mockResolvedValue(base64(largePng));
    const selected = [1, 2, 3, 4].map((id) =>
      image({
        id: `image-${id}`,
        metadata: metadata({ id: `image-${id}`, byteSize: largePng.length }),
      }),
    );
    await expect(buildReviewArchive({ ...options, screenshots: selected })).rejects.toThrow(
      "REVIEW_IMAGE_LIMIT",
    );
    expect(options.readImage).toHaveBeenCalledTimes(3);
  });

  it("bounds labels/annotations while preserving explicit user notes", async () => {
    const options = input();
    options.screenshots = [image({ label: "x".repeat(1_000), annotation: "y".repeat(9_000) })];
    const archive = unzipSync(await buildReviewArchive(options));
    const packet = JSON.parse(strFromU8(archive["review.json"]));
    expect(packet.screenshots[0].label).toHaveLength(300);
    expect(packet.screenshots[0].annotation).toHaveLength(8_000);
    expect(packet.notes).toBe(options.notes);
  });

  it("cancels before a read, after a deferred read, and before ZIP assembly with no images", async () => {
    const options = input();
    await expect(
      buildReviewArchive({ ...options, screenshots: [image()], isActive: () => false }),
    ).rejects.toThrow("REVIEW_CANCELLED");
    expect(options.readImage).not.toHaveBeenCalled();
    let active = true;
    let finish!: (value: string) => void;
    options.readImage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = buildReviewArchive({
      ...options,
      screenshots: [image()],
      isActive: () => active,
    });
    active = false;
    finish(base64(png));
    await expect(pending).rejects.toThrow("REVIEW_CANCELLED");
    await expect(buildReviewArchive({ ...input(), isActive: () => false })).rejects.toThrow(
      "REVIEW_CANCELLED",
    );
  });
});
