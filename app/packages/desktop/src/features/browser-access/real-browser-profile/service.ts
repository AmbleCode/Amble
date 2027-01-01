// Portions Copyright (c) 2025 Nous Research
// (MIT; see legal/third-party-notices.txt).
//
// Owns the "Use my real browser profile" consent: off by default, owner-only, one shared
// browser per Amble data directory, and revoking consent stops the browser and deletes the
// copies of cookies and logins.
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  browserLabel,
  chromiumExecutable,
  detectDefaultChromium,
  realProfileDataDir,
  UNSUPPORTED_CHANNEL,
  type BrowserEnvironment,
  type ChromiumKey,
} from "./browsers.js";
import { closeLeftoverBrowser, type LaunchedBrowser } from "./launcher.js";
import {
  cleanupRealProfileSnapshots,
  snapshotRealProfile,
  type SnapshotErrorCode,
  type SqliteBackup,
} from "./snapshot.js";

export type RealProfileErrorCode =
  | SnapshotErrorCode
  | "REAL_PROFILE_DISABLED"
  | "REAL_PROFILE_UNSUPPORTED_BROWSER"
  | "REAL_PROFILE_CHANNEL_UNSUPPORTED"
  | "REAL_PROFILE_BINARY_MISSING"
  | "REAL_PROFILE_LAUNCH_FAILED";

export type RealProfileResult =
  | { ok: true; browser: ChromiumKey; httpUrl: string; reusedPrevious: boolean }
  | { ok: false; code: RealProfileErrorCode; message: string };

export interface RealProfileServiceOptions {
  /** Reads the saved consent. Read on every call so revocation applies immediately. */
  isEnabled(): boolean | Promise<boolean>;
  env: BrowserEnvironment;
  /** Amble-owned directory holding one snapshot per browser. */
  snapshotRoot: string;
  backup: SqliteBackup;
  launch(options: { executable: string; userDataDir: string }): Promise<LaunchedBrowser>;
  pin?: () => string | undefined;
}

export class RealProfileService {
  private running: { browser: ChromiumKey; handle: LaunchedBrowser } | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: RealProfileServiceOptions) {}

  /** Snapshot, launch the real binary on the copy, and return its DevTools endpoint. */
  ensure(): Promise<RealProfileResult> {
    return this.serialize(() => this.ensureNow());
  }

  /** Called when the setting is turned off: stop the browser and delete the copies. */
  revoke(): Promise<void> {
    return this.serialize(() => this.revokeNow());
  }

  /** At startup: delete copies that a crash or a failed delete left after the setting went off. */
  sweep(): Promise<void> {
    return this.serialize(async () => {
      if (!(await this.options.isEnabled())) await this.revokeNow();
    });
  }

  stop(): Promise<void> {
    return this.serialize(() => this.stopNow());
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => {});
    return next;
  }

  private async stopNow() {
    const current = this.running;
    this.running = null;
    await current?.handle.stop();
  }

  private async revokeNow() {
    await this.stopNow();
    const copies = await fs.readdir(this.options.snapshotRoot).catch(() => []);
    for (const name of copies) {
      await closeLeftoverBrowser(path.join(this.options.snapshotRoot, name));
    }
    await cleanupRealProfileSnapshots(this.options.snapshotRoot);
  }

  private async ensureNow(): Promise<RealProfileResult> {
    if (!(await this.options.isEnabled())) {
      await this.revokeNow();
      return {
        ok: false,
        code: "REAL_PROFILE_DISABLED",
        message: "Using your real browser profile is turned off.",
      };
    }
    if (this.running?.handle.exited?.()) await this.stopNow();
    if (this.running) {
      return {
        ok: true,
        browser: this.running.browser,
        httpUrl: this.running.handle.httpUrl,
        reusedPrevious: true,
      };
    }
    const { env } = this.options;
    const detected = await detectDefaultChromium(env);
    if (detected === UNSUPPORTED_CHANNEL) {
      return {
        ok: false,
        code: "REAL_PROFILE_CHANNEL_UNSUPPORTED",
        message:
          "Your default browser is a Beta, Dev or Canary build. Set a stable Chrome, Edge, Brave or Chromium as default, or turn the setting off.",
      };
    }
    if (detected === null) {
      return {
        ok: false,
        code: "REAL_PROFILE_UNSUPPORTED_BROWSER",
        message:
          "Your default browser is not a supported Chromium browser (Chrome, Edge, Brave, Brave Origin, Chromium). Set one as default, or turn the setting off.",
      };
    }
    const label = browserLabel(detected);
    const executable = chromiumExecutable(detected, env);
    const sourceDir = realProfileDataDir(detected, env);
    if (!executable || !sourceDir) {
      return {
        ok: false,
        code: "REAL_PROFILE_BINARY_MISSING",
        message: `${label} could not be found. Reinstall it, or turn the setting off.`,
      };
    }
    const copyDir = path.join(this.options.snapshotRoot, detected);
    await closeLeftoverBrowser(copyDir);
    const snapshot = await snapshotRealProfile({
      browserLabel: label,
      sourceDir,
      copyDir,
      pin: this.options.pin?.(),
      platform: env.platform,
      backup: this.options.backup,
    });
    if (!snapshot.ok) return snapshot;
    try {
      const handle = await this.options.launch({ executable, userDataDir: snapshot.dir });
      this.running = { browser: detected, handle };
      return {
        ok: true,
        browser: detected,
        httpUrl: handle.httpUrl,
        reusedPrevious: snapshot.reusedPrevious,
      };
    } catch {
      return {
        ok: false,
        code: "REAL_PROFILE_LAUNCH_FAILED",
        message: `${label} could not be started on the copied profile.`,
      };
    }
  }
}
