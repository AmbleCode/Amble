import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CDPSession, Locator, Page } from "@playwright/test";

export const AD_CAPTURE_ENABLED = process.env.AMBLE_AD_CAPTURE === "1";

/** Relative overrides are resolved from the repository, independent of the caller's cwd. */
export function adOutputDirectory(section: "captures" | "flows"): string {
  const repository = path.resolve(__dirname, "../../../../../");
  const root = path.resolve(
    repository,
    process.env.AMBLE_AD_OUTPUT_DIR ?? "output/amble-ad-anywhere",
  );
  return path.join(root, section);
}

/**
 * Records a real, driven Amble UI flow for the advertisement film.
 *
 * - A visible pointer (desktop arrow or touch dot) is drawn in the page and animated
 *   to each target before the real Playwright input lands on the same coordinates.
 * - Frames come from the CDP screencast, so real UI transitions are captured as they
 *   render. `events.json` records every move/click/type with its time so the
 *   compositor can frame the camera around the action.
 *
 * Output: <outDir>/frames/NNNNNN.jpg, <outDir>/frames.json ([{file, t}]), <outDir>/events.json
 */

type Mode = "mouse" | "touch";
interface AdEvent {
  t: number;
  kind: string;
  x?: number;
  y?: number;
  label?: string;
}
interface ScreencastFrame {
  data: string;
  sessionId: number;
}
type FrameWriter = (file: string, bytes: Uint8Array) => Promise<void>;

const MAX_PENDING_FRAME_WRITES = 8;
const MAX_PENDING_FRAME_BYTES = 32 * 1024 * 1024;

const OVERLAY = (mode: Mode) => {
  const install = () => {
    if (document.getElementById("__ad_pointer")) return;
    const root = document.createElement("div");
    root.id = "__ad_pointer";
    root.style.cssText =
      "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .25s";
    const arrow =
      '<svg width="26" height="34" viewBox="0 0 26 34" style="position:absolute;left:-3px;top:-2px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.45))"><path d="M3 2 L3 26 L9 20.5 L13.2 30.5 L17.4 28.7 L13.3 19 L21.5 19 Z" fill="#111" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';
    const dot =
      '<div style="position:absolute;left:-22px;top:-22px;width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,.28);border:2px solid rgba(255,255,255,.85);box-shadow:0 0 18px rgba(147,179,242,.6)"></div>';
    root.innerHTML = `<div id="__ad_ring" style="position:absolute;left:-26px;top:-26px;width:52px;height:52px;border-radius:50%;border:3px solid rgba(147,179,242,.95);opacity:0;transform:scale(.4)"></div><div id="__ad_glyph" style="position:absolute;left:0;top:0;transition:transform .12s">${
      (window as unknown as { __adMode: string }).__adMode === "touch" ? dot : arrow
    }</div>`;
    document.documentElement.appendChild(root);
  };
  (window as unknown as { __adMode: string }).__adMode = mode;
  const w = window as unknown as Record<string, unknown>;
  w.__adPos = w.__adPos ?? { x: -100, y: -100 };
  w.__adInstall = install;
  w.__adMove = (x: number, y: number, ms: number) =>
    new Promise<void>((resolve) => {
      install();
      const root = document.getElementById("__ad_pointer")!;
      root.style.opacity = "1";
      const from = w.__adPos as { x: number; y: number };
      const start = performance.now();
      const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
      // slight arc so the motion reads as a hand, not a tween
      const arc = Math.min(60, Math.hypot(x - from.x, y - from.y) * 0.08);
      const step = (now: number) => {
        const u = Math.min(1, (now - start) / ms);
        const e = ease(u);
        const px = from.x + (x - from.x) * e;
        const py = from.y + (y - from.y) * e - Math.sin(Math.PI * e) * arc;
        root.style.transform = `translate(${px}px, ${py}px)`;
        if (u < 1) requestAnimationFrame(step);
        else {
          w.__adPos = { x, y };
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  w.__adPress = () =>
    new Promise<void>((resolve) => {
      install();
      const glyph = document.getElementById("__ad_glyph")!;
      const ring = document.getElementById("__ad_ring")!;
      glyph.style.transform = "scale(.82)";
      ring.animate(
        [
          { opacity: 0.95, transform: "scale(.4)" },
          { opacity: 0, transform: "scale(1.35)" },
        ],
        { duration: 520, easing: "cubic-bezier(.2,.7,.3,1)" },
      );
      setTimeout(() => {
        glyph.style.transform = "scale(1)";
        resolve();
      }, 140);
    });
  w.__adHide = () => {
    const root = document.getElementById("__ad_pointer");
    if (root) root.style.opacity = "0";
  };
};

export class AdRecorder {
  private cdp: CDPSession | null = null;
  private frames: { file: string; t: number }[] = [];
  private events: AdEvent[] = [];
  private t0 = 0;
  private n = 0;
  private pos = { x: -100, y: -100 };
  private writes = new Set<Promise<void>>();
  private pendingBytes = 0;
  private droppedFrames = 0;
  private captureError: unknown;
  private frameListener?: (frame: ScreencastFrame) => void;
  private stopPromise?: Promise<void>;

  constructor(
    private page: Page,
    private outDir: string,
    private mode: Mode = "mouse",
    private writeFrame: FrameWriter = writeFile,
  ) {}

  /** Call before the first navigation. */
  async install(): Promise<void> {
    await this.page.addInitScript(OVERLAY, this.mode);
  }

  private now(): number {
    return (Date.now() - this.t0) / 1000;
  }

  async start(): Promise<void> {
    if (this.t0 || this.stopPromise) throw new Error("ad-recorder: a take can only start once");
    await mkdir(path.join(this.outDir, "frames"), { recursive: true });
    // Re-arm the overlay on the current document and restore the pointer position.
    await this.page.evaluate(OVERLAY, this.mode);
    await this.page.evaluate((p) => {
      (window as unknown as Record<string, unknown>).__adPos = p;
    }, this.pos);
    const vp = this.page.viewportSize();
    if (!vp) throw new Error("ad-recorder: a fixed viewport is required");
    const dpr = await this.page.evaluate(() => window.devicePixelRatio);
    const cdp = await this.page.context().newCDPSession(this.page);
    this.cdp = cdp;
    this.t0 = Date.now();
    this.frameListener = (frame) => {
      try {
        this.saveFrame(frame);
      } finally {
        void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
      }
    };
    cdp.on("Page.screencastFrame", this.frameListener);
    try {
      await cdp.send("Page.startScreencast", {
        format: "jpeg",
        quality: 92,
        maxWidth: Math.round(vp.width * dpr),
        maxHeight: Math.round(vp.height * dpr),
        everyNthFrame: 1,
      });
      this.mark("start");
    } catch (error) {
      this.captureError = error;
      await this.stop().catch(() => {});
      throw error;
    }
  }

  private saveFrame(frame: ScreencastFrame): void {
    // Check the encoded size before allocating a decoded frame. When storage
    // falls behind, acknowledge and drop frames instead of growing the queue.
    const bytes = Math.ceil(frame.data.length / 4) * 3;
    if (
      this.captureError ||
      this.writes.size >= MAX_PENDING_FRAME_WRITES ||
      bytes > MAX_PENDING_FRAME_BYTES - this.pendingBytes
    ) {
      this.droppedFrames++;
      return;
    }
    const file = `${String(++this.n).padStart(6, "0")}.jpg`;
    const t = this.now();
    this.pendingBytes += bytes;
    const pending = Promise.resolve()
      .then(() =>
        this.writeFrame(path.join(this.outDir, "frames", file), Buffer.from(frame.data, "base64")),
      )
      .then(() => {
        this.frames.push({ file, t });
        return undefined;
      })
      .catch((error: unknown) => {
        this.captureError ??= error;
      })
      .finally(() => {
        this.pendingBytes -= bytes;
        this.writes.delete(pending);
      });
    this.writes.add(pending);
  }

  /** Idempotent cleanup, including failed takes and a failed start command. */
  stop(): Promise<void> {
    return (this.stopPromise ??= this.finish());
  }

  private async finish(): Promise<void> {
    const cdp = this.cdp;
    if (!cdp) return;
    this.mark("end");
    try {
      await cdp.send("Page.stopScreencast");
    } catch (error) {
      this.captureError ??= error;
    } finally {
      if (this.frameListener) cdp.off("Page.screencastFrame", this.frameListener);
      this.cdp = null;
      try {
        await cdp.detach();
      } catch (error) {
        this.captureError ??= error;
      }
    }
    await Promise.all(this.writes);
    this.frames.sort((a, b) => a.file.localeCompare(b.file));
    const metadata = await Promise.allSettled([
      writeFile(path.join(this.outDir, "frames.json"), JSON.stringify(this.frames)),
      writeFile(
        path.join(this.outDir, "events.json"),
        JSON.stringify(
          {
            evidence: "browser-harness-synthetic",
            workflowResult: "see-playwright-report",
            viewport: this.page.viewportSize(),
            mode: this.mode,
            events: this.events,
            droppedFrames: this.droppedFrames,
            captureFailed: this.captureError !== undefined,
          },
          null,
          1,
        ),
      ),
    ]);
    const failedMetadata = metadata.find((result) => result.status === "rejected");
    if (this.captureError || failedMetadata)
      throw new Error("ad-recorder: capture failed; see the test result and capture metadata", {
        cause: this.captureError ?? (failedMetadata as PromiseRejectedResult).reason,
      });
  }

  mark(label: string): void {
    this.events.push({ t: this.now(), kind: "mark", label });
  }

  async pause(ms: number): Promise<void> {
    await this.page.waitForTimeout(ms);
  }

  /** After an app-driven navigation the overlay must be re-armed. */
  async rearm(): Promise<void> {
    await this.page.evaluate(OVERLAY, this.mode);
    await this.page.evaluate((p) => {
      (window as unknown as Record<string, unknown>).__adPos = p;
    }, this.pos);
  }

  async moveToPoint(x: number, y: number, ms = 650): Promise<void> {
    await this.page.evaluate(
      ([targetX, targetY, duration]) =>
        (
          window as unknown as { __adMove: (x: number, y: number, ms: number) => Promise<void> }
        ).__adMove(targetX, targetY, duration),
      [x, y, ms] as const,
    );
    await this.page.mouse.move(x, y);
    this.pos = { x, y };
    this.events.push({ t: this.now(), kind: "move", x, y });
  }

  private async center(target: Locator): Promise<{ x: number; y: number }> {
    await target.scrollIntoViewIfNeeded().catch(() => {});
    const box = await target.boundingBox();
    if (!box) throw new Error("ad-recorder: target has no bounding box");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  async moveTo(target: Locator, ms = 650): Promise<void> {
    const { x, y } = await this.center(target);
    await this.moveToPoint(x, y, ms);
  }

  /** Visible press followed by the real click at the same point. */
  async click(
    target: Locator,
    opts: { ms?: number; label?: string; hold?: number } = {},
  ): Promise<void> {
    await this.moveTo(target, opts.ms ?? 650);
    await this.page.waitForTimeout(opts.hold ?? 180);
    await this.page.evaluate(() =>
      (window as unknown as { __adPress: () => Promise<void> }).__adPress(),
    );
    this.events.push({ t: this.now(), kind: "click", ...this.pos, label: opts.label });
    await this.page.mouse.click(this.pos.x, this.pos.y);
    await this.page.waitForTimeout(120);
    await this.rearm().catch(() => {});
  }

  /** Click the field, then type at a readable human pace. */
  async type(
    target: Locator,
    text: string,
    opts: { delay?: number; label?: string } = {},
  ): Promise<void> {
    await this.click(target, { label: opts.label ?? "focus" });
    this.events.push({ t: this.now(), kind: "type-start", ...this.pos, label: text });
    await this.page.keyboard.type(text, { delay: opts.delay ?? 45 });
    this.events.push({ t: this.now(), kind: "type-end", ...this.pos });
  }

  async press(key: string, label?: string): Promise<void> {
    this.events.push({ t: this.now(), kind: "key", ...this.pos, label: label ?? key });
    await this.page.keyboard.press(key);
  }

  async hide(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as { __adHide: () => void }).__adHide());
  }
}
