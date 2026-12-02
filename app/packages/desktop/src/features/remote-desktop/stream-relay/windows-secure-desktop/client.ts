import { app } from "electron";
import { spawn } from "node:child_process";
import { Duplex } from "node:stream";
import { existsSync } from "node:fs";
import { join } from "node:path";

/** The signed proxy verifies the SYSTEM service before forwarding any bytes. */
export function connectWindowsOwnerDesktop(): Duplex | null {
  if (!app.isPackaged || process.platform !== "win32") return null;
  const executable = join(process.resourcesPath, "native-owner-desktop", "amble-owner-desktop.exe");
  if (!existsSync(executable)) return null;
  const child = spawn(executable, ["--client"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const stream = Duplex.from({ writable: child.stdin, readable: child.stdout });
  child.once("error", (error) => stream.destroy(error));
  child.once("exit", () => stream.destroy());
  stream.once("close", () => {
    child.stdin.end();
    child.kill();
  });
  queueMicrotask(() => stream.emit("connect"));
  return stream;
}
