import { SCREEN_ASK_MAX_TEXT, type ScreenAskTarget } from "@getpaseo/protocol/screen-ask";
import type { Frame, ScreenCapture, ScreenWindow } from "./capture.js";
import type { AskHost } from "./daemon.js";
import { isExcludedApp } from "./exclusions.js";
import type { FocusFacts, Guard } from "./guard.js";
import type { RegionDisplay } from "./overlay.js";
import { blackOut, clipRect, toPictureRect, type Bitmap, type Rect } from "./redact.js";
import type { Selection } from "./selection.js";

/**
 * One ask at a time, held only in memory. Nothing is captured until the person presses the
 * shortcut, and nothing leaves this computer until they press Send on what the preview shows.
 */
export type Permission = "screen" | "accessibility";

export interface Images {
  decode(png: Buffer): Bitmap;
  /** Shrinks large pictures so the model can read them. */
  fit(bitmap: Bitmap): Bitmap;
  dataUrl(bitmap: Bitmap): string;
  encode(bitmap: Bitmap): { mimeType: "image/png" | "image/jpeg"; data: string };
}

export interface ControllerPorts {
  ownPid: number;
  platform: NodeJS.Platform;
  settings(): Promise<{ excludedApps: string[]; provider: string | null; model: string | null }>;
  remember(choice: { provider: string; model: string }): Promise<void>;
  missingPermissions(): Permission[];
  guard: Guard;
  selection(): Selection | null;
  capture(): ScreenCapture;
  pickRegion(frozen: (display: RegionDisplay) => Promise<string>): Promise<Buffer | null>;
  /** A display's centre in the capture library's coordinates. */
  capturePoint(display: RegionDisplay): { x: number; y: number };
  /** Takes Amble's own windows off the screen; the returned function puts them back. */
  hideOwnWindows(): Promise<() => void>;
  images: Images;
  host: AskHost;
  changed(state: AskState): void;
}

export interface AskState {
  busy: "reading" | "capturing" | "sending" | null;
  /** A short code the window turns into a sentence. */
  notice: string | null;
  missing: Permission[];
  textAvailable: boolean;
  capture:
    | { kind: "text"; text: string; cut: boolean; source: string }
    | { kind: "picture"; dataUrl: string; width: number; height: number; source: string }
    | null;
  /** Shown only in the window, never sent. */
  windows: { id: number; app: string; title: string }[] | null;
  targets: ScreenAskTarget[];
  provider: string | null;
  model: string | null;
  answer: string | null;
}

interface Picture {
  bitmap: Bitmap;
  source: string;
}
interface Text {
  text: string;
  cut: boolean;
  source: string;
}

const PASSWORD_MARGIN = 8;

interface Session {
  abort: AbortController;
  selected: Text | null;
  picture: Picture | null;
  showing: "text" | "picture" | null;
  state: AskState;
}

function emptyState(): AskState {
  return {
    busy: null,
    notice: null,
    missing: [],
    textAvailable: false,
    capture: null,
    windows: null,
    targets: [],
    provider: null,
    model: null,
    answer: null,
  };
}

function sameApp(left: string, right: string): boolean {
  const name = (value: string) => value.toLowerCase().replace(/\.exe$/u, "");
  return name(left) === name(right);
}

export class ScreenAskController {
  private session: Session | null = null;
  private opening = false;

  constructor(private readonly ports: ControllerPorts) {}

  state(): AskState {
    return this.session?.state ?? emptyState();
  }

  /** The shortcut: read any highlighted text, then offer region and window. */
  async open(show: () => Promise<void>): Promise<void> {
    if (this.opening || this.session?.state.busy) return;
    this.opening = true;
    this.close();
    const session: Session = {
      abort: new AbortController(),
      selected: null,
      picture: null,
      showing: null,
      state: emptyState(),
    };
    this.session = session;
    try {
      // Read before any Amble window takes focus away from the text.
      const missing = this.ports.missingPermissions();
      let notice: string | null = missing.length ? "permissions" : null;
      if (!missing.includes("accessibility")) {
        const read = await this.readHighlighted();
        session.selected = read.selected;
        notice ??= read.notice;
      }
      if (this.session !== session) return;
      if (session.selected) session.showing = "text";
      this.update(session, {
        missing,
        notice,
        textAvailable: Boolean(session.selected),
        busy: null,
      });
      await show();
    } finally {
      this.opening = false;
    }
    await this.loadTargets(session);
  }

  private async readHighlighted(): Promise<{ selected: Text | null; notice: string | null }> {
    const nothing = (notice: string | null) => ({ selected: null, notice });
    const { excludedApps } = await this.ports.settings();
    const blocked = (facts: FocusFacts) =>
      facts.password || facts.secureInput
        ? "password-field"
        : facts.pid === this.ports.ownPid || isExcludedApp(facts.app, excludedApps)
          ? "excluded-app"
          : null;
    try {
      const before = await this.ports.guard.focus();
      const refused = blocked(before);
      if (refused) return nothing(refused);
      const selection = this.ports.selection();
      if (!selection) return nothing(null);
      // Focus may have moved while the first check ran.
      const after = await this.ports.guard.focus();
      if (after.pid !== before.pid || blocked(after)) return nothing("focus-moved");
      if (
        isExcludedApp(selection.programName, excludedApps) ||
        (selection.fromPointerWindow && !sameApp(selection.programName, after.app))
      )
        return nothing("excluded-app");
      const text = selection.text.slice(0, SCREEN_ASK_MAX_TEXT);
      return {
        selected: { text, cut: text.length < selection.text.length, source: after.app },
        notice: null,
      };
    } catch {
      return nothing("check-failed");
    }
  }

  private async loadTargets(session: Session): Promise<void> {
    try {
      const [targets, saved] = await Promise.all([
        this.ports.host.targets(),
        this.ports.settings(),
      ]);
      const provider = targets.find((target) => target.provider === saved.provider) ?? targets[0];
      const model =
        provider?.models.find((entry) => entry.id === saved.model) ?? provider?.models[0];
      this.update(session, {
        targets,
        provider: provider?.provider ?? null,
        model: model?.id ?? null,
        ...(targets.length ? {} : { notice: "no-model" }),
      });
    } catch {
      this.update(session, { notice: "host-unavailable" });
    }
  }

  useText(): void {
    const session = this.idle();
    if (!session?.selected) return;
    session.showing = "text";
    this.update(session, { windows: null, notice: null, answer: null });
  }

  async pickRegion(): Promise<void> {
    const session = this.idle();
    if (!session || !this.mayCapturePictures(session)) return;
    await this.capturing(session, async () => {
      const restore = await this.ports.hideOwnWindows();
      try {
        await this.captureRegion(session);
      } finally {
        restore();
      }
    });
  }

  private async captureRegion(session: Session): Promise<void> {
    let hidden = 0;
    const buffer = await this.ports.pickRegion(async (display) => {
      const frame = await this.ports
        .capture()
        .display(
          this.ports.capturePoint(display),
          this.ports.platform === "darwin" ? display.width : undefined,
        );
      const bitmap = this.ports.images.decode(frame.png);
      hidden = await this.redact(bitmap, frame);
      return this.ports.images.dataUrl(bitmap);
    });
    if (!buffer || this.session !== session) return;
    this.setPicture(session, this.ports.images.decode(buffer), "Screen region");
    if (hidden) this.update(session, { notice: "hidden-areas" });
  }

  listWindows(): void {
    const session = this.idle();
    if (!session || !this.mayCapturePictures(session)) return;
    void this.capturing(session, async () => {
      const { excludedApps } = await this.ports.settings();
      const windows = this.ports
        .capture()
        .windows()
        .filter((window) => window.title && !this.isHiddenWindow(window, excludedApps))
        .map(({ id, app, title }) => ({ id, app, title }));
      this.update(session, { windows, notice: windows.length ? null : "no-windows" });
    });
  }

  async pickWindow(id: number): Promise<void> {
    const session = this.idle();
    if (!session || !this.mayCapturePictures(session)) return;
    await this.capturing(session, async () => {
      const { excludedApps } = await this.ports.settings();
      const capture = this.ports.capture();
      const target = capture.windows().find((window) => window.id === id);
      if (!target || this.isHiddenWindow(target, excludedApps)) return;
      const [frame, checked] = await Promise.all([
        capture.window(id),
        this.ports.guard.passwords([target]),
      ]);
      const fields = checked.get(id);
      if (!fields) {
        this.update(session, { notice: "window-unchecked" });
        return;
      }
      if (this.session !== session) return;
      const bitmap = this.ports.images.decode(frame.png);
      const rects = fields.map((rect) =>
        toPictureRect(rect, frame.origin, frame.scale, PASSWORD_MARGIN),
      );
      blackOut(bitmap, rects);
      this.setPicture(session, bitmap, target.app);
      this.update(session, { windows: null, notice: rects.length ? "hidden-areas" : null });
    });
  }

  /** The person's own black-out, in picture pixels. */
  blackOut(rect: Rect): void {
    const session = this.idle();
    if (!session?.picture || session.showing !== "picture") return;
    blackOut(session.picture.bitmap, [rect]);
    this.update(session, {});
  }

  remove(): void {
    const session = this.idle();
    if (!session) return;
    if (session.showing === "text") session.selected = null;
    else session.picture = null;
    session.showing = null;
    this.update(session, {
      textAvailable: Boolean(session.selected),
      windows: null,
      notice: null,
      answer: null,
    });
  }

  async send(input: {
    question: string;
    text?: string;
    provider: string;
    model: string;
  }): Promise<void> {
    const session = this.idle();
    if (!session?.showing) return;
    const target = session.state.targets.find((entry) => entry.provider === input.provider);
    if (!target?.models.some((entry) => entry.id === input.model)) return;
    if (!input.question.trim()) return;
    let content: { text: string } | { image: ReturnType<Images["encode"]> };
    if (session.showing === "text") {
      // The text box is what the person sees, including anything they removed from it.
      const text = input.text ?? "";
      if (!text.trim() || text.length > SCREEN_ASK_MAX_TEXT || !session.selected) return;
      session.selected = { ...session.selected, text };
      content = { text };
    } else {
      content = { image: this.ports.images.encode(session.picture!.bitmap) };
    }
    this.update(session, {
      busy: "sending",
      answer: null,
      notice: null,
      provider: input.provider,
      model: input.model,
    });
    try {
      await this.ports.remember({ provider: input.provider, model: input.model });
      session.abort.signal.throwIfAborted();
      const answer = await this.ports.host.ask(
        { provider: input.provider, model: input.model, question: input.question, ...content },
        session.abort.signal,
      );
      this.update(session, { answer, busy: null });
    } catch {
      this.update(session, { busy: null, notice: "answer-failed" });
    }
  }

  /** Drops everything captured and cancels anything in flight. */
  close(): void {
    const session = this.session;
    if (!session) return;
    this.session = null;
    session.abort.abort();
    session.picture?.bitmap.data.fill(0);
    session.picture = null;
    session.selected = null;
    session.state = emptyState();
  }

  private idle(): Session | null {
    return this.session && !this.session.state.busy && !this.opening ? this.session : null;
  }

  private mayCapturePictures(session: Session): boolean {
    const missing = this.ports.missingPermissions();
    if (!missing.length) return true;
    this.update(session, { missing, notice: "permissions" });
    return false;
  }

  private async capturing(session: Session, work: () => Promise<void>): Promise<void> {
    this.update(session, { busy: "capturing", notice: null, answer: null });
    try {
      await work();
    } catch {
      this.update(session, { notice: "capture-failed" });
    } finally {
      this.update(session, { busy: null });
    }
  }

  private isHiddenWindow(window: ScreenWindow, excludedApps: readonly string[]): boolean {
    return window.pid === this.ports.ownPid || isExcludedApp(window.app, excludedApps);
  }

  /** Blacks out excluded apps and password fields before the person sees the frozen screen. */
  private async redact(bitmap: Bitmap, frame: Frame): Promise<number> {
    const { excludedApps } = await this.ports.settings();
    const inPicture = (rect: Rect, margin = 0) =>
      toPictureRect(rect, frame.origin, frame.scale, margin);
    const windows = this.ports
      .capture()
      .windows()
      .filter((window) => clipRect(inPicture(window.rect), bitmap.width, bitmap.height));
    const excluded = windows.filter((window) => this.isHiddenWindow(window, excludedApps));
    const checkable = windows.filter((window) => !excluded.includes(window));
    const checked = await this.ports.guard.passwords(checkable);
    const rects = excluded.map((window) => inPicture(window.rect));
    for (const window of checkable) {
      const fields = checked.get(window.id);
      if (fields) rects.push(...fields.map((field) => inPicture(field, PASSWORD_MARGIN)));
      else rects.push(inPicture(window.rect));
    }
    blackOut(bitmap, rects);
    return rects.length;
  }

  private setPicture(session: Session, bitmap: Bitmap, source: string): void {
    session.picture?.bitmap.data.fill(0);
    session.picture = { bitmap: this.ports.images.fit(bitmap), source };
    session.showing = "picture";
  }

  private update(session: Session, change: Partial<AskState>): void {
    if (this.session !== session) return;
    const { showing, selected, picture } = session;
    let capture: AskState["capture"] = null;
    if (showing === "text" && selected) capture = { kind: "text", ...selected };
    else if (showing === "picture" && picture)
      capture = {
        kind: "picture",
        dataUrl: this.ports.images.dataUrl(picture.bitmap),
        width: picture.bitmap.width,
        height: picture.bitmap.height,
        source: picture.source,
      };
    session.state = { ...session.state, ...change, capture };
    this.ports.changed(session.state);
  }
}
