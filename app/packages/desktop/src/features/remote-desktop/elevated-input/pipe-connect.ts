import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { win32 } from "node:path";
import { Duplex } from "node:stream";

/**
 * The connection to the elevated input service. Node cannot limit what the owner of a
 * named pipe may do with the caller's identity, so the pipe is opened by the installed
 * service program in its `--relay` mode, which grants identification only and talks to
 * the running service alone. Its first output byte says it is connected.
 */
export function installedElevatedProgram(
  programFiles: string | undefined = process.env.ProgramW6432 ?? process.env.ProgramFiles,
): string | null {
  if (!programFiles) return null;
  return win32.join(programFiles, "AmbleCode", "ElevatedInput", "amble-elevated-input.exe");
}

export interface ElevatedPipeConnectOptions {
  program?: string | null;
  exists?: (path: string) => boolean;
  run?: (program: string) => ChildProcessWithoutNullStreams;
}

const runRelay = (program: string) =>
  spawn(program, ["--relay"], { stdio: "pipe", windowsHide: true });

export function connectElevatedPipe(options: ElevatedPipeConnectOptions = {}): Duplex {
  const program = options.program === undefined ? installedElevatedProgram() : options.program;
  let child: ChildProcessWithoutNullStreams | undefined;
  let connected = false;
  const socket = new Duplex({
    write(chunk: Buffer, _encoding, done) {
      if (!child) return done(new Error("ELEVATED_PIPE_UNAVAILABLE"));
      child.stdin.write(chunk, done);
    },
    read() {
      child?.stdout.resume();
    },
    destroy(error, done) {
      child?.kill();
      done(error);
    },
  });
  if (!program || !(options.exists ?? existsSync)(program)) {
    process.nextTick(() => socket.destroy(new Error("ELEVATED_PIPE_UNAVAILABLE")));
    return socket;
  }
  child = (options.run ?? runRelay)(program);
  child.on("error", (error) => socket.destroy(error));
  child.on("exit", () => socket.destroy());
  child.stdin.on("error", (error) => socket.destroy(error));
  child.stdout.on("data", (chunk: Buffer) => {
    if (socket.destroyed) return;
    let bytes = chunk;
    if (!connected) {
      connected = true;
      socket.emit("connect");
      bytes = chunk.subarray(1);
    }
    if (bytes.length > 0 && !socket.push(bytes)) child?.stdout.pause();
  });
  return socket;
}
