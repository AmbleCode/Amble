import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  CHECKPOINT_CODES,
  CHECKPOINT_LIMITS,
  validateCheckpointBundle,
  type CheckpointBundle,
  type CheckpointManifest,
} from "./index.js";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
function signed(
  manifestChanges: Partial<CheckpointManifest> = {},
  contents: Record<string, string> = {},
): CheckpointBundle {
  const manifest: CheckpointManifest = {
    version: 1,
    scope: {
      principalId: "account",
      projectId: "project",
      workspaceId: "transfer",
      cloudComputerId: "cloud",
    },
    createdAt: "2026-10-22T00:00:00.000Z",
    parentRevision: null,
    git: { head: null, branch: "développement", dirty: true, statusHash: digest("dirty") },
    continuation: null,
    files: [{ path: "app.ts", bytes: 0, sha256: null }],
    totalBytes: 0,
    ...manifestChanges,
  };
  return { revision: digest(JSON.stringify(manifest)), manifest, contents, continuationText: null };
}
describe("cloud checkpoint received manifest security", () => {
  test("accepts portable Git metadata and explicit absent-file records", () => {
    const bundle = signed();
    expect(validateCheckpointBundle(bundle)).toEqual(bundle);
  });
  test("denies oversized file counts and byte bounds even with a matching manifest digest", () => {
    const tooMany = Array.from({ length: CHECKPOINT_LIMITS.files + 1 }, (_, i) => ({
      path: `file-${i}.ts`,
      bytes: 0,
      sha256: null,
    }));
    for (const manifest of [
      { files: tooMany },
      {
        files: [
          { path: "app.ts", bytes: CHECKPOINT_LIMITS.fileBytes + 1, sha256: digest("large") },
        ],
        totalBytes: CHECKPOINT_LIMITS.fileBytes + 1,
      },
      {
        files: Array.from({ length: 17 }, (_, i) => ({
          path: `${i}.ts`,
          bytes: CHECKPOINT_LIMITS.fileBytes,
          sha256: digest("large"),
        })),
        totalBytes: CHECKPOINT_LIMITS.fileBytes * 17,
      },
    ])
      expect(() => validateCheckpointBundle(signed(manifest))).toThrow(CHECKPOINT_CODES.TAMPERED);
  });
  test.each([
    ["src.ts", "SRC.ts"],
    ["src", "src/app.ts"],
    ["café.ts", "cafe\u0301.ts"],
    ["../../outside.ts"],
    [".env.local"],
    ["src /app.ts"],
    [".git/config"],
  ])("denies received traversal, exclusions and portable-name alias %j", (...paths: string[]) => {
    // Vitest spreads each array row into the callback's arguments.
    const files = paths.map((path) => ({ path, bytes: 0, sha256: null }));
    expect(() => validateCheckpointBundle(signed({ files }))).toThrow(CHECKPOINT_CODES.TAMPERED);
  });
  test("denies altered metadata, missing blobs and private data outside the reviewed file set", () => {
    const text = "code";
    const valid = signed(
      { files: [{ path: "app.ts", bytes: 4, sha256: digest(text) }], totalBytes: 4 },
      { "app.ts": Buffer.from(text).toString("base64") },
    );
    expect(validateCheckpointBundle(valid)).toEqual(valid);
    expect(() => validateCheckpointBundle({ ...valid, contents: {} })).toThrow(
      CHECKPOINT_CODES.TAMPERED,
    );
    expect(() =>
      validateCheckpointBundle({
        ...valid,
        contents: { ...valid.contents, "unreviewed.ts": "YWJj" },
      }),
    ).toThrow(CHECKPOINT_CODES.TAMPERED);
    expect(() =>
      validateCheckpointBundle({
        ...valid,
        manifest: { ...valid.manifest, git: { ...valid.manifest.git, branch: "other" } },
      }),
    ).toThrow(CHECKPOINT_CODES.TAMPERED);
    expect(() =>
      validateCheckpointBundle({ ...valid, continuationText: "unreviewed task" }),
    ).toThrow(CHECKPOINT_CODES.TAMPERED);
  });
});
