import { describe, expect, it } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  ServerInfoStatusPayloadSchema,
} from "./messages.js";
import { ComparisonBaseRefSchema } from "./review-base.js";
import { FileGitStatusSnapshotSchema, MAX_FILE_GIT_STATUS_ENTRIES } from "./file-git-status.js";

const status = {
  cwd: "/repo",
  pathStyle: "posix",
  state: "ready",
  files: [],
  revision: "r1",
  generatedAt: "2026-10-16T12:00:00.000Z",
  omitted: 0,
};
describe("optional read-only checkout features", () => {
  it("retains legacy default requests and omitted capabilities", () => {
    const request = {
      type: "subscribe_checkout_diff_request",
      cwd: "/repo",
      requestId: "legacy",
      compare: { mode: "base", baseRef: "main" },
    };
    expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
    expect(
      ServerInfoStatusPayloadSchema.parse({ status: "server_info", serverId: "old" }).features,
    ).toBeUndefined();
  });
  it("preserves an exact canonical override only for Base reads", () => {
    const ref = "refs/heads/feature\u00a0name";
    const compare = { mode: "base", baseRef: "main", comparisonBaseRef: ref };
    expect(
      SessionInboundMessageSchema.parse({
        type: "checkout.diff.get.request",
        cwd: "/repo",
        requestId: "read",
        compare,
      }),
    ).toMatchObject({ compare });
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "checkout.diff.get.request",
        cwd: "/repo",
        requestId: "bad",
        compare: { ...compare, mode: "uncommitted" },
      }).success,
    ).toBe(false);
    expect(
      SessionInboundMessageSchema.parse({
        type: "checkout.commits.list.request",
        cwd: "/repo",
        requestId: "commits",
        comparisonBaseRef: ref,
      }),
    ).toMatchObject({ comparisonBaseRef: ref });
    for (const value of [
      "main",
      "refs/tags/v1",
      "refs/heads/../other",
      "refs/heads/a.lock/b",
      "refs/heads/has space",
      "refs/remotes/origin/a\nname",
      "refs/heads/name^{}",
    ])
      expect(ComparisonBaseRefSchema.safeParse(value).success, value).toBe(false);
  });
  it("bounds file metadata and keeps paths within the admitted root", () => {
    const file = { path: "src/a.ts", indexStatus: "M", workingStatus: " ", conflicted: false };
    expect(FileGitStatusSnapshotSchema.parse({ ...status, files: [file] }).files).toEqual([file]);
    for (const path of ["/private", "../other", "src/../secret", "C:/private", "bad\0name"])
      expect(
        FileGitStatusSnapshotSchema.safeParse({ ...status, files: [{ ...file, path }] }).success,
      ).toBe(false);
    expect(
      FileGitStatusSnapshotSchema.safeParse({
        ...status,
        files: Array.from({ length: MAX_FILE_GIT_STATUS_ENTRIES + 1 }, () => file),
      }).success,
    ).toBe(false);
  });
  it("admits only the negotiated metadata family and metadata-free permission endings", () => {
    expect(
      SessionInboundMessageSchema.parse({
        type: "checkout.file_status.subscribe.request",
        cwd: "/repo",
        requestId: "files",
      }),
    ).toMatchObject({ requestId: "files" });
    for (const type of ["checkout.file_status.subscribe.response", "checkout.file_status.update"])
      expect(
        SessionOutboundMessageSchema.parse({
          type,
          payload: {
            ...status,
            subscriptionId: "owned",
            ...(type.endsWith("response") ? { requestId: "files" } : {}),
          },
        }),
      ).toMatchObject({ type });
    expect(
      SessionOutboundMessageSchema.parse({
        type: "checkout.file_status.ended",
        payload: {
          subscriptionId: "owned",
          code: "PERMISSION_DENIED",
          files: [{ path: "secret" }],
        },
      }),
    ).toEqual({
      type: "checkout.file_status.ended",
      payload: {
        subscriptionId: "owned",
        code: "PERMISSION_DENIED",
      },
    });
  });
});
