import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

export const SETUP_SCRIPT_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_OUTPUT_BYTES = 65536;

export interface SetupScriptResult {
  exitCode: number | null;
  timedOut: boolean;
  output: string;
}

export type SetupScriptRunner = (input: {
  script: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
  signal?: AbortSignal;
}) => Promise<SetupScriptResult>;

/** Runs the script with `sh -c` in the project root. Output is bounded; nothing is logged raw. */
export const runSetupScriptWithShell: SetupScriptRunner = ({
  script,
  cwd,
  env,
  timeoutMs,
  signal,
}) =>
  new Promise((resolve, reject) => {
    const child = spawn("/bin/sh", ["-c", script], {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      signal,
    });
    let output = "";
    let timedOut = false;
    const collect = (chunk: Buffer) => {
      if (output.length < MAX_OUTPUT_BYTES) output += chunk.toString("utf8");
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, timedOut, output: output.slice(0, MAX_OUTPUT_BYTES) });
    });
  });

export function setupScriptDigest(script: string): string {
  return createHash("sha256").update(script).digest("hex");
}

async function readMarker(markerPath: string): Promise<string | null> {
  try {
    return (JSON.parse(await readFile(markerPath, "utf8")) as { digest?: string }).digest ?? null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Runs the setup script once per distinct script. A changed script runs again; an unchanged
 * one is skipped after a restart. A failure leaves no marker, so the next start retries it,
 * and the caller treats it as unavailable rather than admitting work on a half-set-up host.
 */
export async function runSetupScriptOnce(input: {
  script: string | undefined;
  root: string;
  markerPath: string;
  env: NodeJS.ProcessEnv;
  run?: SetupScriptRunner;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<"skipped" | "ran"> {
  if (!input.script?.trim()) return "skipped";
  const digest = setupScriptDigest(input.script);
  if ((await readMarker(input.markerPath)) === digest) return "skipped";
  const result = await (input.run ?? runSetupScriptWithShell)({
    script: input.script,
    cwd: input.root,
    env: input.env,
    timeoutMs: input.timeoutMs ?? SETUP_SCRIPT_TIMEOUT_MS,
    signal: input.signal,
  });
  if (result.timedOut) throw new Error("CLOUD_RUNTIME_SETUP_TIMEOUT");
  if (result.exitCode !== 0) throw new Error("CLOUD_RUNTIME_SETUP_FAILED");
  await writeFile(input.markerPath, JSON.stringify({ digest }), { mode: 0o600 });
  return "ran";
}
