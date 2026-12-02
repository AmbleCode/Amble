import { execCommand } from "../../../utils/spawn.js";

/** Called only after the native adapter validates its provider's HTTPS login URL. */
export async function openNativeLoginUrl(url: string): Promise<void> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || url.length > 4096)
    throw new Error("PROVIDER_ACCOUNT_LOGIN_FAILED");
  let command = "xdg-open";
  if (process.platform === "win32") command = "rundll32.exe";
  else if (process.platform === "darwin") command = "open";
  const args = process.platform === "win32" ? ["url.dll,FileProtocolHandler", url] : [url];
  await execCommand(command, args, { timeout: 10_000, maxBuffer: 16_384, envMode: "internal" });
}
