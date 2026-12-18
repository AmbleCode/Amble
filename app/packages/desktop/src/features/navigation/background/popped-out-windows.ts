import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readDetachedTabWindowRequest } from "../../../window/detached-tab-request.js";

export interface PoppedOutWindow {
  route: string;
  token: string;
  bounds: { x: number; y: number; width: number; height: number };
}

const FILE_NAME = "popped-out-windows.json";
const MAX_WINDOWS = 16;

function readBounds(value: unknown): PoppedOutWindow["bounds"] | null {
  if (!value || typeof value !== "object") return null;
  const { x, y, width, height } = value as Record<string, unknown>;
  if (![x, y, width, height].every((entry) => Number.isFinite(entry))) return null;
  return { x: x as number, y: y as number, width: width as number, height: height as number };
}

export function readPoppedOutWindows(value: unknown): PoppedOutWindow[] {
  const entries = (value as { windows?: unknown } | null)?.windows;
  if (!Array.isArray(entries)) return [];
  return entries.slice(0, MAX_WINDOWS).flatMap((entry) => {
    const request = readDetachedTabWindowRequest(entry);
    const bounds = readBounds((entry as { bounds?: unknown } | null)?.bounds);
    return request && bounds ? [{ route: request.route, token: request.token, bounds }] : [];
  });
}

/** The windows open now, kept on disk so the next start can reopen them. */
export function createPoppedOutWindowStore(userDataPath: string) {
  const filePath = path.join(userDataPath, FILE_NAME);
  return {
    load(): PoppedOutWindow[] {
      try {
        return readPoppedOutWindows(JSON.parse(readFileSync(filePath, "utf8")));
      } catch {
        return [];
      }
    },
    // Synchronous: quit ends with app.exit, which would drop a pending write.
    save(windows: readonly PoppedOutWindow[]): void {
      mkdirSync(userDataPath, { recursive: true });
      const temporary = `${filePath}.tmp.${process.pid}`;
      writeFileSync(temporary, `${JSON.stringify({ version: 1, windows })}\n`, "utf8");
      renameSync(temporary, filePath);
    },
  };
}

export type PoppedOutWindowStore = ReturnType<typeof createPoppedOutWindowStore>;
