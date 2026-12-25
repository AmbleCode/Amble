import { beforeEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("node:util", () => ({ promisify: () => fixture.execute }));
import { extractWindowsExecutableIcon } from "./windows-app-icon.js";

beforeEach(() => {
  fixture.execute.mockReset();
});

test("treats executable paths as data and bounds the hidden icon helper", async () => {
  const target = "C:\\Apps\\a';$(ignored)\\Unity.exe";
  fixture.execute.mockResolvedValue({ stdout: " aWNvbg==\r\n" });
  expect(await extractWindowsExecutableIcon(target)).toBe("data:image/png;base64,aWNvbg==");
  const [command, args, options] = fixture.execute.mock.calls[0];
  expect(command).toBe("powershell.exe");
  expect(args.slice(0, 3)).toEqual(["-NoProfile", "-NonInteractive", "-EncodedCommand"]);
  expect(Buffer.from(args[3], "base64").toString("utf16le")).not.toContain(target);
  expect(options).toMatchObject({
    windowsHide: true,
    timeout: 5_000,
    maxBuffer: 32_768,
    env: { AMBLE_STREAM_ICON_TARGET: target },
  });
});

test.each(["", "not a PNG payload", "a".repeat(32_001)])(
  "ignores missing or invalid icon output",
  async (stdout) => {
    fixture.execute.mockResolvedValue({ stdout });
    expect(await extractWindowsExecutableIcon("C:\\Apps\\Unity.exe")).toBeNull();
  },
);

test("helper failure leaves Electron fallback available", async () => {
  fixture.execute.mockRejectedValue(new Error("timeout"));
  expect(await extractWindowsExecutableIcon("C:\\Apps\\Unity.exe")).toBeNull();
});
