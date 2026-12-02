import { expect, test, vi } from "vitest";
import {
  UserComposerAttachmentSchema,
  normalizeComposerAttachment,
  toDraftInputIfReady,
} from "@/stores/draft-store/state";
import {
  createWorkspaceFileAttachment,
  isWorkspaceFileComposerAttachment,
  workspaceFileAttachmentToAgentAttachment,
} from "./workspace-file";
import { splitComposerAttachmentsForSubmit } from "@/composer/attachments/submit";
import { prepareQueuedAttachmentStage } from "@/composer/attachments/stage";
import { replaceCapturedAttachment } from "@/features/file-previews/file-freshness";

// The node unistyles stub has no syntax palette; the review UI is covered by browser tests.
vi.mock("@/components/diff-viewer", () => ({ DiffViewer: () => null }));

function attachment() {
  return {
    ...createWorkspaceFileAttachment({
      path: "src/app.ts",
      selection: { kind: "line_range", startLine: 2, endLine: 3 },
    }),
    capture: {
      serverId: "host",
      workspaceId: "workspace",
      cwd: "/approved",
      content: "first\nsecond\nthird\nfourth",
      capturedAt: 1,
    },
  };
}

test("captured drag records reject invalid and oversized metadata", () => {
  const captured = attachment();
  expect(isWorkspaceFileComposerAttachment(captured)).toBe(true);
  expect(
    isWorkspaceFileComposerAttachment({ ...captured, capture: { content: "missing scope" } }),
  ).toBe(false);
  expect(
    isWorkspaceFileComposerAttachment({
      ...captured,
      capture: { ...captured.capture, content: "x".repeat(262145) },
    }),
  ).toBe(false);
});

test("draft parse, normalization and reload preserve captured content and scope", () => {
  const captured = attachment();
  expect(UserComposerAttachmentSchema.parse(JSON.parse(JSON.stringify(captured)))).toEqual(
    captured,
  );
  expect(normalizeComposerAttachment(captured)).toEqual(captured);
  expect(
    toDraftInputIfReady({
      lifecycle: "active",
      input: { text: "unsent edits", attachments: [captured] },
      updatedAt: 1,
      version: 1,
    })?.attachments[0],
  ).toEqual(captured);
  expect(
    UserComposerAttachmentSchema.safeParse({
      ...captured,
      capture: { ...captured.capture, content: "x".repeat(262145) },
    }).success,
  ).toBe(false);
});

test("capture submits only the selected captured lines, preserving reference-only behavior", async () => {
  const captured = attachment();
  const wire = workspaceFileAttachmentToAgentAttachment(captured);
  expect(wire.text).toBe(
    "Workspace file: src/app.ts\nLines: 2-3\nCaptured content:\nsecond\nthird",
  );
  expect(splitComposerAttachmentsForSubmit([captured]).attachments).toEqual([wire]);
  expect(
    (
      await prepareQueuedAttachmentStage({
        attachments: [captured],
        supportsForgeAttachments: true,
        includeImages: true,
      })
    )?.attachments,
  ).toEqual([wire]);
  expect(
    workspaceFileAttachmentToAgentAttachment(createWorkspaceFileAttachment({ path: "src/app.ts" }))
      .text,
  ).toBe("Workspace file: src/app.ts");
});

test("a refreshed draft cannot rewrite an already serialized or queued message", () => {
  const captured = attachment();
  const sent = splitComposerAttachmentsForSubmit([captured]);
  const next = { ...captured, capture: { ...captured.capture, content: "changed" } };
  const normalizedCurrent = [normalizeComposerAttachment(captured)];
  const draft = replaceCapturedAttachment(
    normalizedCurrent,
    captured,
    next,
    (value) => JSON.stringify(value) === JSON.stringify(captured),
  );
  expect(draft[0]).toEqual(next);
  expect(sent.attachments[0]).toMatchObject({
    text: "Workspace file: src/app.ts\nLines: 2-3\nCaptured content:\nsecond\nthird",
  });
  expect(captured.capture.content).toBe("first\nsecond\nthird\nfourth");
});
