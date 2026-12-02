import { expect, test, vi } from "vitest";
import { createDesktopClipboardActions, type DesktopClipboardContext } from "./index";

function fixture() {
  const write = vi.fn(async () => ({ requestId: "write", result: { status: "written" as const } }));
  const read = vi.fn(async () => ({
    requestId: "read",
    result: { status: "read" as const, text: "remote" },
  }));
  let context: DesktopClipboardContext | null = {
    client: { readDesktopClipboard: read, writeDesktopClipboard: write },
    sessionId: "session",
    scope: {},
    allowed: true,
    control: true,
  };
  const readText = vi.fn(async () => "local");
  const writeText = vi.fn(async (_text: string) => {});
  const feedback = vi.fn();
  const pending = vi.fn();
  const actions = createDesktopClipboardActions({
    context: () => context,
    adapter: { readText, writeText },
    feedback,
    pending,
  });
  return {
    actions,
    write,
    read,
    readText,
    writeText,
    feedback,
    pending,
    context: () => context!,
    setContext: (value: DesktopClipboardContext | null) => {
      context = value;
    },
  };
}

test("clipboard actions require explicit admission and control only for sending", async () => {
  const f = fixture();
  f.setContext({ ...f.context(), allowed: false });
  await f.actions.send();
  await f.actions.copy();
  expect(f.readText).not.toHaveBeenCalled();
  expect(f.read).not.toHaveBeenCalled();
  f.setContext({ ...f.context(), allowed: true, control: false });
  await f.actions.send();
  await f.actions.copy();
  expect(f.write).not.toHaveBeenCalled();
  expect(f.writeText).toHaveBeenCalledWith("remote");
});

test("validates local Unicode and byte bounds before dispatch, preserving normal plain text", async () => {
  const f = fixture();
  for (const text of ["\uD800", "null\u0000text", "😀".repeat(16_385)]) {
    f.readText.mockResolvedValueOnce(text);
    await f.actions.send();
  }
  expect(f.write).not.toHaveBeenCalled();
  f.readText.mockResolvedValueOnce("line\r\n\t😀");
  await f.actions.send();
  expect(f.write).toHaveBeenCalledWith("session", "line\r\n\t😀");
});

test("late local and remote reads cannot affect a replaced or revoked session", async () => {
  const f = fixture();
  let finish!: (text: string) => void;
  f.readText.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const send = f.actions.send();
  f.setContext({ ...f.context(), sessionId: "replacement" });
  finish("old text");
  await send;
  expect(f.write).not.toHaveBeenCalled();
  let result!: (value: Awaited<ReturnType<typeof f.read>>) => void;
  f.read.mockReturnValueOnce(
    new Promise((resolve) => {
      result = resolve;
    }),
  );
  const copy = f.actions.copy();
  f.setContext({ ...f.context(), allowed: false });
  result({ requestId: "read", result: { status: "read", text: "old remote" } });
  await copy;
  expect(f.writeText).not.toHaveBeenCalled();
  expect(f.feedback).not.toHaveBeenCalled();
});

test("duplicate actions are blocked and canceled requests cannot clear a new action", async () => {
  const f = fixture();
  let first!: (text: string) => void;
  f.readText.mockReturnValueOnce(
    new Promise((resolve) => {
      first = resolve;
    }),
  );
  const original = f.actions.send();
  await f.actions.copy();
  expect(f.read).not.toHaveBeenCalled();
  f.actions.cancel();
  expect(f.pending).toHaveBeenLastCalledWith(false);
  let finishCopy!: (value: Awaited<ReturnType<typeof f.read>>) => void;
  f.read.mockReturnValueOnce(
    new Promise((resolve) => {
      finishCopy = resolve;
    }),
  );
  const successor = f.actions.copy();
  expect(f.pending).toHaveBeenLastCalledWith(true);
  first("old");
  await original;
  expect(f.pending).toHaveBeenLastCalledWith(true);
  expect(f.writeText).not.toHaveBeenCalled();
  finishCopy({ requestId: "read", result: { status: "read", text: "successor" } });
  await successor;
  expect(f.pending).toHaveBeenLastCalledWith(false);
  expect(f.writeText).toHaveBeenCalledOnce();
  expect(f.write).not.toHaveBeenCalled();
});

test("failed or revoked writes report an unknown result and never retry", async () => {
  const f = fixture();
  f.write.mockRejectedValueOnce(new Error("private host detail"));
  await f.actions.send();
  expect(f.feedback).toHaveBeenLastCalledWith(expect.stringContaining("result is unknown"));
  f.write.mockResolvedValueOnce({
    requestId: "write",
    result: { status: "denied", code: "STREAM_REVOKED" },
  } as never);
  await f.actions.send();
  expect(f.feedback).toHaveBeenLastCalledWith(expect.stringContaining("result is unknown"));
  expect(f.write).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(f.feedback.mock.calls)).not.toContain("private host detail");
});
