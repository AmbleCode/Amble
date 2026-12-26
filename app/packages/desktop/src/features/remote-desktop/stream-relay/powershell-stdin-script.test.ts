import type { spawn } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
import { spawnWindowsHelper, WINDOWS_INPUT_HELPER_SCRIPT } from "./input-windows.js";
import { spawnPowerShellStdinScript, STDIN_SCRIPT_BOOTSTRAP } from "./powershell-stdin-script.js";

const windows = process.platform === "win32";
/** CreateProcess limit for the whole command line. */
const COMMAND_LINE_LIMIT = 32_767;

function run(child: ReturnType<typeof spawnPowerShellStdinScript>, input: string) {
  let out = "";
  let err = "";
  child.stdout?.on("data", (chunk) => (out += String(chunk)));
  child.stderr?.on("data", (chunk) => (err += String(chunk)));
  child.stdin?.end(input);
  return new Promise<{ code: number | null; out: string; err: string }>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out, err }));
  });
}

describe("PowerShell helper scripts sent on stdin", () => {
  it("keeps the script off the command line, however long it grows", () => {
    const write = vi.fn();
    const spawnProcess = vi.fn(() => ({ stdin: { write } }));
    const script = `# ${"x".repeat(COMMAND_LINE_LIMIT)}`;

    spawnPowerShellStdinScript(script, {}, spawnProcess as unknown as typeof spawn);

    const [command, args] = spawnProcess.mock.calls[0] as unknown as [string, string[]];
    expect([command, ...args].join(" ").length).toBeLessThan(1024);
    expect(args.at(-1)).toBe(STDIN_SCRIPT_BOOTSTRAP);
    const [line] = write.mock.calls[0] as [string];
    expect(line.endsWith("\n")).toBe(true);
    expect(Buffer.from(line, "base64").toString("utf8")).toBe(script);
  });

  it.runIf(windows)(
    "runs a script over the limit and leaves later input lines for it",
    async () => {
      const script = `# ${"x".repeat(COMMAND_LINE_LIMIT)}
$script:prefix = 'got'
function Echo-Line($line) { [Console]::Out.WriteLine("$script:prefix $line") }
Echo-Line ([Console]::In.ReadLine())`;
      const child = spawnPowerShellStdinScript(script, {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });

      const result = await run(child, "next\n");

      expect(result).toMatchObject({ code: 0, err: "" });
      expect(result.out.trim()).toBe("got next");
    },
    60_000,
  );

  it.runIf(windows)(
    "compiles the input helper with nothing on stderr",
    async () => {
      const child = spawnPowerShellStdinScript(
        `$script:named=@{}\n$script:codes=@{}\n${WINDOWS_INPUT_HELPER_SCRIPT}`,
        { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
      );

      expect(await run(child, "")).toEqual({ code: 0, out: "", err: "" });
    },
    60_000,
  );

  // Launches the shipped input helper itself. No command is sent, so no input is injected.
  it.runIf(windows)(
    "starts the input helper and lets it exit when its input closes",
    async () => {
      expect(WINDOWS_INPUT_HELPER_SCRIPT.length).toBeGreaterThan(COMMAND_LINE_LIMIT);
      const child = spawnWindowsHelper();
      const exit = new Promise<number | null>((resolve, reject) => {
        const process = child as unknown as ReturnType<typeof spawnPowerShellStdinScript>;
        process.on("error", reject);
        process.on("close", resolve);
      });
      child.stdin.end?.();

      expect(await exit).toBe(0);
    },
    60_000,
  );
});
