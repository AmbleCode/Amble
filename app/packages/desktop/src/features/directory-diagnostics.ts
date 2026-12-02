import { writeFileSync } from "node:fs";
import type { BrowserWindow } from "electron";

/**
 * Support aid: when started with AMBLE_DIAG_OUT=<file>, append the renderer's directory counts (see
 * the app's diagnostics/directory-diag.ts) to that file every 15 seconds for a few minutes. It reads
 * counts and ids only, and does nothing unless the variable is set.
 */
export function startDirectoryDiagnostics(win: BrowserWindow): void {
  const out = process.env.AMBLE_DIAG_OUT?.trim();
  if (!out) return;
  let runs = 0;
  const append = (text: string) =>
    writeFileSync(out, `${new Date().toISOString()} ${text}\n`, { flag: "a" });
  const timer = setInterval(() => {
    runs += 1;
    if (win.isDestroyed() || runs > 20) {
      clearInterval(timer);
      return;
    }
    win.webContents
      .executeJavaScript(
        "typeof window.__ambleDiag === 'function' ? JSON.stringify(window.__ambleDiag()) : 'no-diag-hook'",
      )
      .then((result: string) => append(result))
      .catch((error: unknown) => append(`ERROR ${String(error)}`));
  }, 15_000);
  win.on("closed", () => clearInterval(timer));
}
