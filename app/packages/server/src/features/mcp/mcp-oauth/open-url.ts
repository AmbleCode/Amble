import { spawn } from "node:child_process";

/**
 * Opens an https URL in the default browser on the host computer. Arguments are passed
 * as an array, never through a shell, so a URL cannot inject a command.
 */
export async function openUrlOnHost(url: string): Promise<void> {
  if (!/^https:\/\/[^\s]+$/.test(url)) throw new Error("MCP_OAUTH_OPEN_REFUSED");
  let command = "xdg-open";
  if (process.platform === "win32") command = "rundll32";
  else if (process.platform === "darwin") command = "open";
  const args = process.platform === "win32" ? ["url.dll,FileProtocolHandler", url] : [url];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "ignore",
      detached: true,
      windowsHide: true,
    });
    child.once("error", () => reject(new Error("MCP_OAUTH_OPEN_FAILED")));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
