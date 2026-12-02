import { open, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { MAX_COOKIE_FILE_BYTES } from "./cookies.js";
import { profileError } from "./contracts.js";
import type { ProfilesStore } from "./manager.js";

/** Main supplies a dedicated metadata path under userData. It never accepts a renderer path. */
export function createBrowserProfilesStore(metadataPath: string): ProfilesStore {
  return {
    async load() {
      try {
        const text = await readFile(metadataPath, "utf8");
        if (Buffer.byteLength(text) > 32768) throw new Error("invalid metadata");
        return JSON.parse(text);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        return profileError(
          "BROWSER_PROFILE_STORAGE_INVALID",
          "Browser profiles could not be loaded. Restore the profile catalog before creating profiles.",
        );
      }
    },
    async save(metadata) {
      await mkdir(dirname(metadataPath), { recursive: true });
      const temp = `${metadataPath}.${randomUUID()}.tmp`;
      try {
        await writeFile(temp, JSON.stringify(metadata), { flag: "wx", mode: 0o600 });
        await rename(temp, metadataPath);
      } finally {
        await unlink(temp).catch(() => {});
      }
    },
  };
}

/** Only call with the result of the native file picker, after caller validation. */
export async function readBrowserCookieFile(path: string): Promise<string> {
  const file = await open(path, "r");
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_COOKIE_FILE_BYTES)
      return profileError(
        "BROWSER_PROFILE_COOKIE_TOO_LARGE",
        "Choose a cookie file of 2 MB or smaller.",
      );
    const data = Buffer.alloc(MAX_COOKIE_FILE_BYTES + 1);
    const { bytesRead } = await file.read(data, 0, data.length, 0);
    if (bytesRead > MAX_COOKIE_FILE_BYTES)
      return profileError(
        "BROWSER_PROFILE_COOKIE_TOO_LARGE",
        "Choose a cookie file of 2 MB or smaller.",
      );
    return data.subarray(0, bytesRead).toString("utf8");
  } finally {
    await file.close();
  }
}
