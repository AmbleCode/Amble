import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createWhisperRuntime, pcmToWav, runWhisper, whisperArguments } from "./server/whisper-cli";
import type { spawn } from "node:child_process";

const parent = fileURLToPath(
  new URL("../../../.tmp/fork-sharing-20261016/whisper/", import.meta.url),
);
const roots: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const root of roots.splice(0)) {
    expect(path.resolve(root).startsWith(path.resolve(parent) + path.sep)).toBe(true);
    await rm(root, { recursive: true, force: true });
  }
});
test("PCM accepts canonical bounded mono16k audio and creates exact WAV without ffmpeg", () => {
  const wav = pcmToWav("AAABAA==");
  expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
  expect(wav.readUInt32LE(24)).toBe(16_000);
  expect(wav.readUInt16LE(22)).toBe(1);
  expect(wav.subarray(44)).toEqual(Buffer.from([0, 0, 1, 0]));
  for (const value of ["!", "AA==", "AAAA", "ABABAB==", Buffer.alloc(960_002).toString("base64")])
    expect(() => pcmToWav(value)).toThrow("WHISPER_AUDIO_INVALID");
});
function childFixture() {
  const child = Object.assign(new EventEmitter(), {
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    kill: vi.fn(() => true),
  });
  const spawnChild = vi.fn(() => child) as unknown as typeof spawn;
  return { child, spawnChild };
}
test("CLI uses argv without shell, CPU-only/WAV-only, hidden window and no inherited credentials", async () => {
  const f = childFixture();
  const args = whisperArguments("model ; $(x)", "audio.wav", "output path", "uk");
  const done = runWhisper(
    "C:/trusted runtime/whisper-cli.exe",
    args,
    new AbortController().signal,
    f.spawnChild,
  );
  expect(f.spawnChild).toHaveBeenCalledWith(
    "C:/trusted runtime/whisper-cli.exe",
    args,
    expect.objectContaining({ shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }),
  );
  expect(args).toContain("--no-gpu");
  expect(args).toContain("uk");
  expect(args).not.toContain("--translate");
  const options = vi.mocked(f.spawnChild).mock.calls[0][2]!;
  expect(Object.keys(options.env!)).not.toContain("OPENAI_API_KEY");
  expect(Object.keys(options.env!)).not.toContain("PATH");
  f.child.emit("close", 0);
  await done;
  expect(f.child.kill).not.toHaveBeenCalled();
});
test.each(["cancel", "output", "timeout"])(
  "%s stops the owned CLI, escalates, waits for close and removes timers/listeners",
  async (kind) => {
    vi.useFakeTimers();
    const f = childFixture();
    const abort = new AbortController();
    const done = runWhisper("whisper-cli", [], abort.signal, f.spawnChild);
    const expected = expect(done).rejects.toThrow(
      kind === "cancel" ? "WHISPER_CANCELLED" : "WHISPER_RUNTIME_FAILED",
    );
    if (kind === "cancel") abort.abort();
    else if (kind === "output") f.child.stdout.emit("data", Buffer.alloc(65_537));
    else await vi.advanceTimersByTimeAsync(120_000);
    expect(f.child.kill).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1500);
    expect(f.child.kill).toHaveBeenCalledWith("SIGKILL");
    f.child.emit("close", null);
    await expected;
    expect(vi.getTimerCount()).toBe(0);
  },
);
test("runtime writes only a private WAV, reads a bounded transcript and cleans invocation files", async () => {
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(path.join(parent, "runtime-"));
  roots.push(root);
  const executable = path.join(
    root,
    process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli",
  );
  await writeFile(executable, "fixture only, never executed");
  const run = vi.fn(async (_executable: string, args: string[]) => {
    const audio = args[args.indexOf("--file") + 1];
    expect((await readFile(audio)).toString("ascii", 0, 4)).toBe("RIFF");
    await writeFile(`${args[args.indexOf("--output-file") + 1]}.txt`, " Привіт! ");
  });
  const runtime = createWhisperRuntime(root, run);
  expect(
    await runtime.transcribe({
      executable,
      modelPath: "model.bin",
      pcm: "AAAAAA==",
      language: "uk",
      signal: new AbortController().signal,
    }),
  ).toBe("Привіт!");
  expect(await readdir(root)).toEqual([path.basename(executable)]);
});
