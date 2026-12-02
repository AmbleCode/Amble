import { execFile } from "node:child_process";
import { expect, test, vi } from "vitest";
import {
  desktopCursorOverlay,
  readWindowsCursorImage,
  windowsNeedsCursorOverlay,
} from "./windows-cursor.js";

vi.mock("node:child_process", () => ({ execFile: vi.fn() }));

test.each([
  [null, "0", true],
  [null, "1", false],
  [null, "unexpected", false],
  [new Error("unavailable"), "0", false],
])(
  "cursor fallback requires a successful mouse-absent probe: %s / %s",
  async (error, stdout, expected) => {
    vi.mocked(execFile).mockImplementation((...args: unknown[]) => {
      const callback = args.at(-1) as (error: Error | null, stdout: string) => void;
      callback(error, stdout);
      return {} as ReturnType<typeof execFile>;
    });
    await expect(windowsNeedsCursorOverlay()).resolves.toBe(expected);
    expect(execFile).toHaveBeenLastCalledWith(
      "powershell.exe",
      expect.arrayContaining(["-NoProfile", "-NonInteractive"]),
      { windowsHide: true, timeout: 3000, maxBuffer: 1024 },
      expect.any(Function),
    );
  },
);

const displays = [
  { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
  { id: 2, bounds: { x: -1280, y: 100, width: 1280, height: 720 } },
];

test("only the actual host pointer inside the selected display is normalized", () => {
  expect(desktopCursorOverlay("2", displays, { x: -640, y: 460 })).toEqual({
    visible: true,
    x: 0.5,
    y: 0.5,
    screenWidth: 1280,
  });
  expect(desktopCursorOverlay("2", displays, { x: -1280, y: 100 })).toEqual({
    visible: true,
    x: 0,
    y: 0,
    screenWidth: 1280,
  });
  expect(desktopCursorOverlay("1", displays, { x: -640, y: 460 })).toEqual({ visible: false });
});

test("removed displays, invalid geometry and out-of-screen positions hide the fallback", () => {
  for (const point of [
    { x: 0, y: 460 },
    { x: -640, y: 820 },
    { x: NaN, y: 460 },
  ])
    expect(desktopCursorOverlay("2", displays, point)).toEqual({ visible: false });
  expect(desktopCursorOverlay("missing", displays, { x: 0, y: 0 })).toEqual({ visible: false });
  expect(
    desktopCursorOverlay("2", [{ id: 2, bounds: { x: 0, y: 0, width: 0, height: 720 } }], {
      x: 0,
      y: 0,
    }),
  ).toEqual({ visible: false });
});

test("native cursor pixels use physical screen width without changing the pointer hotspot", () => {
  for (const scaleFactor of [1, 1.25, 1.5, 1.75, 2, 3]) {
    expect(
      desktopCursorOverlay("1", [{ ...displays[0]!, scaleFactor }], { x: 960, y: 540 }),
    ).toEqual({
      visible: true,
      x: 0.5,
      y: 0.5,
      screenWidth: 1920 * scaleFactor,
    });
  }
  for (const scaleFactor of [0, -1, NaN, Infinity, 9]) {
    expect(desktopCursorOverlay("1", [{ ...displays[0]!, scaleFactor }], { x: 1, y: 1 })).toEqual({
      visible: false,
    });
  }
});

test("native cursor probe bounds the image, hotspot, PNG dimensions, process and cancellation", async () => {
  const header = Buffer.alloc(24);
  Buffer.from("89504e470d0a1a0a", "hex").copy(header);
  header.writeUInt32BE(48, 16);
  header.writeUInt32BE(48, 20);
  const png = header.toString("base64");
  const signal = new AbortController().signal;
  for (const [error, output, accepted] of [
    [null, `48,48,0,1,${png}`, true],
    [null, `48,48,48,0,${png}`, false],
    [null, `49,48,0,0,${png}`, false],
    [null, `257,48,0,0,${png}`, false],
    [null, "48,48,0,0,not-a-png", false],
    [new Error("denied"), `48,48,0,0,${png}`, false],
  ] as const) {
    vi.mocked(execFile).mockImplementation((...args: unknown[]) => {
      const callback = args.at(-1) as (error: Error | null, stdout: string) => void;
      callback(error, output);
      return {} as ReturnType<typeof execFile>;
    });
    expect(await readWindowsCursorImage(signal)).toEqual(
      accepted ? { width: 48, height: 48, hotspotX: 0, hotspotY: 1, png } : null,
    );
  }
  expect(execFile).toHaveBeenLastCalledWith(
    "powershell.exe",
    expect.arrayContaining(["-NoProfile", "-NonInteractive"]),
    { windowsHide: true, timeout: 3000, maxBuffer: 128 * 1024, signal },
    expect.any(Function),
  );
});
