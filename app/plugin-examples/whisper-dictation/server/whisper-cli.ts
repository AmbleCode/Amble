import { spawn, type ChildProcess } from "node:child_process";
import { lstat, mkdtemp, open, readFile, rmdir, unlink } from "node:fs/promises";
import path from "node:path";
import { MAX_PCM_BYTES, type Language } from "../shared/catalog";
import { ordinaryDirectory } from "./storage";

export interface Transcription {
  executable: string;
  modelPath: string;
  pcm: string;
  language: Language;
  signal: AbortSignal;
}
export interface WhisperRuntime {
  transcribe(input: Transcription): Promise<string>;
}
export function pcmToWav(encoded: string): Buffer {
  const pcm = Buffer.from(encoded, "base64");
  if (
    pcm.length < 2 ||
    pcm.length % 2 ||
    pcm.length > MAX_PCM_BYTES ||
    pcm.toString("base64") !== encoded
  )
    throw new Error("WHISPER_AUDIO_INVALID");
  const wav = Buffer.alloc(44 + pcm.length);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + pcm.length, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16_000, 24);
  wav.writeUInt32LE(32_000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(pcm.length, 40);
  pcm.copy(wav, 44);
  return wav;
}
export function whisperArguments(
  model: string,
  wav: string,
  output: string,
  language: Language,
): string[] {
  return [
    "--model",
    model,
    "--file",
    wav,
    "--language",
    language,
    "--threads",
    "2",
    "--no-gpu",
    "--no-prints",
    "--no-timestamps",
    "--output-txt",
    "--output-file",
    output,
  ];
}
export async function validateExecutable(executable: string): Promise<void> {
  if (
    !path.isAbsolute(executable) ||
    executable.includes("\0") ||
    (process.platform === "win32" && path.extname(executable).toLowerCase() !== ".exe")
  )
    throw new Error("WHISPER_RUNTIME_PATH_INVALID");
  const stat = await lstat(executable).catch(() => null);
  if (!stat?.isFile() || stat.isSymbolicLink()) throw new Error("WHISPER_RUNTIME_UNAVAILABLE");
}
export function runWhisper(
  executable: string,
  argv: string[],
  signal: AbortSignal,
  spawnChild: typeof spawn = spawn,
): Promise<void> {
  if (signal.aborted) throw new Error("WHISPER_CANCELLED");
  return new Promise((resolve, reject) => {
    let child: ChildProcess;
    let bytes = 0;
    let failed = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const terminate = () => {
      failed = true;
      child.kill();
      killTimer ??= setTimeout(() => child.kill("SIGKILL"), 1500);
      killTimer.unref();
    };
    try {
      // Do not forward provider credentials, loader overrides or shell settings.
      const env =
        process.platform === "win32"
          ? { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR }
          : {};
      child = spawnChild(executable, argv, {
        shell: false,
        windowsHide: true,
        cwd: path.dirname(executable),
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      reject(new Error("WHISPER_RUNTIME_FAILED"));
      return;
    }
    const deadline = setTimeout(terminate, 120_000);
    const output = (part: Buffer) => {
      bytes += part.length;
      if (bytes > 65_536) terminate();
    };
    child.stdout?.on("data", output);
    child.stderr?.on("data", output);
    signal.addEventListener("abort", terminate, { once: true });
    const finish = (code: number | null) => {
      clearTimeout(deadline);
      clearTimeout(killTimer);
      signal.removeEventListener("abort", terminate);
      if (failed || signal.aborted || code !== 0)
        reject(new Error(signal.aborted ? "WHISPER_CANCELLED" : "WHISPER_RUNTIME_FAILED"));
      else resolve();
    };
    child.once("error", () => finish(null));
    child.once("close", finish);
    if (signal.aborted) terminate();
  });
}
export function createWhisperRuntime(
  root: string,
  run: typeof runWhisper = runWhisper,
): WhisperRuntime {
  return {
    async transcribe(input) {
      await validateExecutable(input.executable);
      if (input.signal.aborted) throw new Error("WHISPER_CANCELLED");
      const wav = pcmToWav(input.pcm);
      await ordinaryDirectory(root);
      const directory = await mkdtemp(path.join(root, "whisper-audio-"));
      const recording = path.join(directory, "recording.wav");
      const output = path.join(directory, "transcript");
      try {
        const handle = await open(recording, "wx", 0o600);
        try {
          await handle.writeFile(wav);
        } finally {
          await handle.close();
        }
        await run(
          input.executable,
          whisperArguments(input.modelPath, recording, output, input.language),
          input.signal,
        );
        if (input.signal.aborted) throw new Error("WHISPER_CANCELLED");
        const stat = await lstat(`${output}.txt`);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 32_768)
          throw new Error("WHISPER_TRANSCRIPT_INVALID");
        return (await readFile(`${output}.txt`, "utf8")).trim();
      } finally {
        // Only fixed files created for this invocation, never recursive removal.
        await Promise.all(
          [recording, `${output}.txt`].map((file) =>
            unlink(file).catch((error: NodeJS.ErrnoException) => {
              if (error.code !== "ENOENT") throw error;
            }),
          ),
        );
        await rmdir(directory);
      }
    },
  };
}
