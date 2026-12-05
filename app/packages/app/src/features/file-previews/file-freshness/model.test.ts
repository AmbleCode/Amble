import { expect, test, vi } from "vitest";
import { createWorkspaceFileAttachment } from "@/attachments/workspace-file";
import type { WorkspaceFileComposerAttachment } from "@/attachments/types";
import {
  createFileFreshnessModel,
  MAX_CAPTURE_BYTES,
  replaceCapturedAttachment,
  type FreshnessScope,
  type FreshnessReadResult,
} from "./model";

function fixture(captured = true) {
  const scope: FreshnessScope = {
    serverId: "host",
    workspaceId: "workspace",
    cwd: "/approved",
    conversationId: "chat",
    draftOwner: {},
  };
  const attachment: WorkspaceFileComposerAttachment = {
    ...createWorkspaceFileAttachment({ path: "src/file.ts" }),
    ...(captured
      ? {
          capture: {
            serverId: scope.serverId,
            workspaceId: scope.workspaceId,
            cwd: scope.cwd,
            content: "before\r\n",
            capturedAt: 1,
          },
        }
      : {}),
  };
  let current = { scope, attachments: [attachment], enabled: true };
  let disk = "after\r\n";
  const read = vi.fn(
    async (): Promise<FreshnessReadResult> => ({
      kind: "text",
      bytes: new TextEncoder().encode(disk),
    }),
  );
  const replace = vi.fn();
  const model = createFileFreshnessModel({
    scope,
    attachment,
    getCurrent: () => current,
    read,
    replace,
    now: () => 20,
  });
  return {
    model,
    read,
    replace,
    scope,
    attachment,
    setCurrent: (value: typeof current) => {
      current = value;
    },
    setDisk: (value: string) => {
      disk = value;
    },
  };
}

test("checking reports changed exact content without mutating the draft; review is read-only", async () => {
  const f = fixture();
  await f.model.check();
  expect(f.read).toHaveBeenCalledWith("/approved", "src/file.ts", MAX_CAPTURE_BYTES);
  expect(f.model.getState()).toEqual({ status: "changed", content: "after\r\n", reviewing: false });
  f.model.review();
  expect(f.model.getState()).toMatchObject({ reviewing: true });
  expect(f.replace).not.toHaveBeenCalled();
  expect(f.attachment.capture?.content).toBe("before\r\n");
});

test("capture and refresh explicitly read authorized bytes, retaining the original immutable attachment", async () => {
  const f = fixture(false);
  f.setDisk("\ufeffexact\r\n");
  await f.model.check();
  expect(f.replace.mock.calls[0][1].capture).toMatchObject({
    content: "\ufeffexact\r\n",
    capturedAt: 20,
    serverId: "host",
    workspaceId: "workspace",
  });
  expect(f.attachment.capture).toBeUndefined();
  const captured = fixture();
  await captured.model.check();
  captured.setDisk("newest authorized bytes");
  await captured.model.refresh();
  expect(captured.read).toHaveBeenCalledTimes(2);
  expect(captured.replace.mock.calls[0][1].capture.content).toBe("newest authorized bytes");
  expect(captured.attachment.capture?.content).toBe("before\r\n");
});

test.each(["host", "workspace", "conversation", "draft", "removed", "edited", "locked", "closed"])(
  "late reads cannot update a changed %s",
  async (change) => {
    const f = fixture(false);
    let finish!: (value: FreshnessReadResult) => void;
    f.read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = f.model.check();
    let scope = f.scope;
    let attachments = [f.attachment];
    if (change === "host") scope = { ...scope, serverId: "other" };
    if (change === "workspace") scope = { ...scope, workspaceId: "other" };
    if (change === "conversation") scope = { ...scope, conversationId: "other" };
    if (change === "draft") scope = { ...scope, draftOwner: {} };
    if (change === "removed") attachments = [];
    if (change === "edited") attachments = [{ ...f.attachment, path: "edited.ts" }];
    f.setCurrent({ scope, attachments, enabled: change !== "locked" });
    if (change === "closed") f.model.close();
    finish({ kind: "text", bytes: new TextEncoder().encode("late") });
    await pending;
    expect(f.replace).not.toHaveBeenCalled();
  },
);

test("denied refresh keeps captured bytes, returns a fixed diagnostic and never echoes the host error", async () => {
  const f = fixture();
  await f.model.check();
  f.read.mockRejectedValueOnce(new Error("denied /secret/project token=credential"));
  await f.model.refresh();
  expect(f.model.getState()).toEqual({
    status: "unavailable",
    code: "FILE_FRESHNESS_READ_DENIED_OR_UNAVAILABLE",
  });
  expect(f.replace).not.toHaveBeenCalled();
  expect(f.attachment.capture?.content).toBe("before\r\n");
});

test.each(["../../outside", "/absolute", "C:\\outside", "\\\\server\\share"])(
  "unsafe source %s never reaches the gateway",
  async (path) => {
    const f = fixture(false);
    f.attachment.path = path;
    await f.model.check();
    expect(f.read).not.toHaveBeenCalled();
    expect(f.model.getState()).toMatchObject({
      status: "unavailable",
      code: "FILE_FRESHNESS_UNSUPPORTED_SOURCE",
    });
  },
);

test("a capture from another host cannot be checked or refreshed", async () => {
  const f = fixture();
  f.attachment.capture!.serverId = "other";
  await f.model.check();
  expect(f.read).not.toHaveBeenCalled();
  expect(f.model.getState()).toMatchObject({ code: "FILE_FRESHNESS_SCOPE_CHANGED" });
});

test.each(["binary", "oversized", "invalid-utf8"])(
  "unsupported %s sources are not captured",
  async (kind) => {
    const f = fixture(false);
    let bytes = new Uint8Array([0xff]);
    if (kind === "oversized") bytes = new Uint8Array(MAX_CAPTURE_BYTES + 1);
    f.read.mockResolvedValueOnce({ kind: kind === "binary" ? "binary" : "text", bytes });
    await f.model.check();
    expect(f.model.getState().status).toBe("unavailable");
    expect(f.replace).not.toHaveBeenCalled();
  },
);

test("an unchanged file and empty capture remain truthful without a refresh", async () => {
  const f = fixture();
  f.setDisk("before\r\n");
  await f.model.check();
  expect(f.model.getState()).toEqual({ status: "current" });
  expect(f.replace).not.toHaveBeenCalled();
});

test("a functional replacement preserves unrelated attachments and refuses an absent draft item", () => {
  const f = fixture();
  const other = { ...f.attachment, path: "other.ts" };
  const next = { ...f.attachment, capture: { ...f.attachment.capture!, content: "new" } };
  const current = [f.attachment, other];
  expect(replaceCapturedAttachment(current, f.attachment, next)).toEqual([next, other]);
  expect(current[0]).toBe(f.attachment);
  const removed = [other];
  expect(replaceCapturedAttachment(removed, f.attachment, next)).toBe(removed);
});

test("a paused composer can retry after a discarded read without staying busy", async () => {
  const f = fixture(false);
  let finish!: (value: FreshnessReadResult) => void;
  f.read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.model.check();
  f.setCurrent({ scope: f.scope, attachments: [f.attachment], enabled: false });
  finish({ kind: "text", bytes: new TextEncoder().encode("ignored") });
  await pending;
  expect(f.model.getState().status).toBe("reference");
  f.setCurrent({ scope: f.scope, attachments: [f.attachment], enabled: true });
  await f.model.check();
  expect(f.replace).toHaveBeenCalledOnce();
});
