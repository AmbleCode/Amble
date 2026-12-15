import { expect, test, vi } from "vitest";
import { readDesktopPreview, type DesktopPreviewSource } from "./desktop-preview.js";

const image = {
  status: "image" as const,
  format: "jpeg" as const,
  base64: "AAAA",
  width: 768,
  height: 480,
  capturedAtMs: 1,
};

function screen(overrides: Partial<DesktopPreviewSource> = {}) {
  const snapshot = vi.fn(async () => image);
  const source: DesktopPreviewSource = {
    engine: {
      nativeSnapshotAvailable: () => true,
      listDesktopScreens: () => [{ id: "screen-1", label: "Main" }],
      snapshot,
    } as unknown as DesktopPreviewSource["engine"],
    allowed: () => true,
    locked: () => false,
    ...overrides,
  };
  return { source, snapshot };
}

const read = (source: DesktopPreviewSource, controlling: () => string | null = () => "Notes") =>
  readDesktopPreview({ agentId: "a", source: {}, screen: source, controlling });

test("answers a still only while the agent controls an application", async () => {
  const { source, snapshot } = screen();
  expect(await read(source, () => null)).toMatchObject({ app: null, frame: null });
  expect(snapshot).not.toHaveBeenCalled();
  expect(await read(source)).toMatchObject({
    app: "Notes",
    screenId: "screen-1",
    frame: { dataBase64: "AAAA" },
  });
});

test("takes no still for someone who may not view the desktop or of a locked computer", async () => {
  const denied = screen({ allowed: () => false });
  expect(await read(denied.source)).toMatchObject({
    app: null,
    frame: null,
    error: expect.any(String),
  });
  expect(denied.snapshot).not.toHaveBeenCalled();
  const locked = screen({ locked: () => true });
  expect(await read(locked.source)).toMatchObject({ frame: null, paused: "locked" });
  expect(locked.snapshot).not.toHaveBeenCalled();
});

test("drops a still when access or control ended while it was taken", async () => {
  const allowed = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
  expect((await read(screen({ allowed }).source)).frame).toBeNull();
  const controlling = vi.fn().mockReturnValueOnce("Notes").mockReturnValue(null);
  expect((await read(screen().source, controlling)).frame).toBeNull();
});

test("shares one capture between people asking at once", async () => {
  const { source, snapshot } = screen();
  await Promise.all([read(source), read(source)]);
  expect(snapshot).toHaveBeenCalledTimes(1);
});
