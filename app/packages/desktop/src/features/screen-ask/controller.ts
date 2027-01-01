import {
  SCREEN_ASK_MAX_HISTORY,
  SCREEN_ASK_MAX_TEXT,
  type ScreenAskTarget,
  type ScreenAskTurn,
} from "@getpaseo/protocol/screen-ask";
import type { Frame, ScreenCapture, ScreenWindow } from "./capture.js";
import type { AskHost, AskInput } from "./daemon.js";
import { isExcludedApp } from "./exclusions.js";
import type { FocusFacts, Guard } from "./guard.js";
import {
  blackOut,
  clipRect,
  crop,
  fitInside,
  toPictureRect,
  type Bitmap,
  type Rect,
} from "./redact.js";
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

/** The screen under the pointer, in Electron's coordinates. The overlay covers it. */
export interface Display extends Rect {
  /** The pointer, from the display's top left. */
  cursor: { x: number; y: number };
}

export interface ControllerPorts {
  ownPid: number;
  platform: NodeJS.Platform;
  settings(): Promise<{
    excludedApps: string[];
    provider: string | null;
    model: string | null;
    thinkingOptionId: string | null;
  }>;
  remember(choice: ModelChoice): Promise<void>;
  missingPermissions(): Permission[];
  guard: Guard;
  selection(): Selection | null;
  capture(): ScreenCapture;
  display(): Display;
  /** A display's centre in the capture library's coordinates. */
  capturePoint(display: Display): { x: number; y: number };
  /** Takes Amble's own windows off the screen; the returned function puts them back. */
  hideOwnWindows(): Promise<() => void>;
  images: Images;
  host: AskHost;
  changed(state: AskState): void;
}

export interface ModelChoice {
  provider: string;
  model: string;
  thinkingOptionId: string | null;
}

/** "attach" hands the picture to the chat draft instead of asking a model. */
export type AskMode = "ask" | "attach";

export interface AskState {
  attach: boolean;
  busy: "reading" | "capturing" | "sending" | null;
  /** A short code the window turns into a sentence. */
  notice: string | null;
  missing: Permission[];
  textAvailable: boolean;
  /** Where the overlay puts a box that has no selection to sit under. */
  cursor: { x: number; y: number };
  /** The screen as it was at the shortcut, with excluded apps and password fields blacked out. */
  frozen: string | null;
  capture:
    | { kind: "text"; text: string; cut: boolean; source: string }
    | {
        kind: "picture";
        dataUrl: string;
        width: number;
        height: number;
        source: string;
        /** Where the overlay draws it. */
        rect: Rect;
      }
    | null;
  /** Windows the person can click, topmost first. Shown only in the overlay, never sent. */
  windows: { id: number; app: string; title: string; rect: Rect }[];
  targets: ScreenAskTarget[];
  provider: string | null;
  model: string | null;
  thinkingOptionId: string | null;
  /** The host is still listing the models. */
  modelsLoading: boolean;
  /** Why there is no model to send to. Kept apart from `notice`, which a selection clears. */
  modelProblem: "no-model" | "host-unavailable" | null;
  /** The host can take a reasoning effort. */
  effort: boolean;
  answer: string | null;
  /** Every answered question about this capture, oldest first. */
  turns: ScreenAskTurn[];
  /** The question being answered, or the one that failed. */
  question: string | null;
  /** The host can take a follow-up. */
  followUps: boolean;
}

interface Picture {
  bitmap: Bitmap;
  source: string;
  rect: Rect;
}
/** The blacked-out screen, held so that a region can be cut from it. */
interface Screen {
  bitmap: Bitmap;
  /** Picture pixels per overlay unit. */
  scale: number;
}
interface Text {
  text: string;
  cut: boolean;
  source: string;
}

const PASSWORD_MARGIN = 8;

interface Grabbed {
  frame: Frame;
  windows: ScreenWindow[];
}

interface Session {
  abort: AbortController;
  selected: Text | null;
  picture: Picture | null;
  display: Display;
  screen: Screen | null;
  showing: "text" | "picture" | null;
  /** What the person approved with Send. Follow-ups send exactly this again. */
  sent: Pick<AskInput, "provider" | "model" | "thinkingOptionId" | "text" | "image"> | null;
  /** In the chat window: nothing more can be captured, picked or changed. */
  chatting: boolean;
  state: AskState;
}

function emptyState(): AskState {
  return {
    attach: false,
    busy: null,
    notice: null,
    missing: [],
    textAvailable: false,
    cursor: { x: 0, y: 0 },
    frozen: null,
    capture: null,
    windows: [],
    targets: [],
    provider: null,
    model: null,
    thinkingOptionId: null,
    modelsLoading: false,
    modelProblem: null,
    effort: false,
    answer: null,
    turns: [],
    question: null,
    followUps: false,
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

  /** The shortcut: read any highlighted text, freeze the screen, then show the overlay. */
  async open(show: (display: Display) => Promise<void>, mode: AskMode = "ask"): Promise<void> {
    const attach = mode === "attach";
    if (this.opening || this.session?.state.busy) return;
    this.opening = true;
    this.close();
    const display = this.ports.display();
    const session: Session = {
      abort: new AbortController(),
      selected: null,
      picture: null,
      display,
      screen: null,
      showing: null,
      sent: null,
      chatting: false,
      state: { ...emptyState(), attach, cursor: display.cursor },
    };
    this.session = session;
    try {
      // Read before any Amble window takes focus away from the text.
      const missing = this.ports.missingPermissions();
      let notice: string | null = missing.length ? "permissions" : null;
      // A picture for the draft never reads the highlighted text.
      if (!attach && !missing.includes("accessibility")) {
        const read = await this.readHighlighted();
        session.selected = read.selected;
        notice ??= read.notice;
      }
      if (this.session !== session) return;
      if (session.selected) session.showing = "text";
      // Taken before the overlay exists, so the overlay is in neither the picture nor the list.
      const grabbed = missing.length ? null : await this.grab(session);
      if (this.session !== session) return;
      const frame = grabbed === "failed" ? null : grabbed;
      this.update(session, {
        missing,
        notice: grabbed === "failed" ? "capture-failed" : notice,
        textAvailable: Boolean(session.selected),
        busy: frame ? "capturing" : null,
      });
      await show(display);
      const targets = attach ? undefined : this.loadTargets(session);
      if (frame) await this.freeze(session, frame);
      await targets;
    } finally {
      this.opening = false;
    }
  }

  private async grab(session: Session): Promise<Grabbed | "failed"> {
    let restore: (() => void) | null = null;
    try {
      restore = await this.ports.hideOwnWindows();
      const capture = this.ports.capture();
      const frame = await capture.display(
        this.ports.capturePoint(session.display),
        this.ports.platform === "darwin" ? session.display.width : undefined,
      );
      return { frame, windows: capture.windows() };
    } catch {
      return "failed";
    } finally {
      restore?.();
    }
  }

  /** The overlay is given the picture only after it has been blacked out. */
  private async freeze(session: Session, { frame, windows }: Grabbed): Promise<void> {
    try {
      const { excludedApps } = await this.ports.settings();
      const bitmap = this.ports.images.decode(frame.png);
      const hidden = await this.redact(bitmap, frame, windows);
      if (this.session !== session) {
        bitmap.data.fill(0);
        return;
      }
      const scale = bitmap.width / session.display.width;
      session.screen = { bitmap, scale };
      const onScreen = windows.flatMap((window) => {
        if (!window.title || this.isHiddenWindow(window, excludedApps)) return [];
        const picture = toPictureRect(window.rect, frame.origin, frame.scale);
        const visible = clipRect(picture, bitmap.width, bitmap.height);
        if (!visible) return [];
        const { id, app, title } = window;
        const rect = {
          x: visible.x / scale,
          y: visible.y / scale,
          width: visible.width / scale,
          height: visible.height / scale,
        };
        return [{ id, app, title, rect }];
      });
      this.update(session, {
        busy: null,
        frozen: this.ports.images.dataUrl(bitmap),
        windows: onScreen,
        ...(hidden && !session.state.notice ? { notice: "hidden-areas" } : {}),
      });
    } catch {
      this.update(session, { busy: null, notice: "capture-failed" });
    }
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
    this.update(session, { modelsLoading: true, modelProblem: null });
    try {
      const [{ targets, followUps, effort }, saved] = await Promise.all([
        this.ports.host.targets(),
        this.ports.settings(),
      ]);
      const provider = targets.find((target) => target.provider === saved.provider) ?? targets[0];
      const model =
        provider?.models.find((entry) => entry.id === saved.model) ?? provider?.models[0];
      this.update(session, {
        targets,
        followUps,
        effort,
        provider: provider?.provider ?? null,
        model: model?.id ?? null,
        thinkingOptionId:
          effort && model && model.id === saved.model ? saved.thinkingOptionId : null,
        modelsLoading: false,
        modelProblem: targets.length ? null : "no-model",
      });
    } catch {
      this.update(session, { modelsLoading: false, modelProblem: "host-unavailable" });
    }
  }

  /** Asks the host again, after it was away or an account was added. */
  async reloadModels(): Promise<void> {
    const session = this.editing();
    if (session && !session.state.modelsLoading) await this.loadTargets(session);
  }

  /** A pick from Amble's model picker. Only what the host offers for this can be chosen. */
  async chooseModel(choice: ModelChoice): Promise<boolean> {
    const session = this.editing();
    if (!session) return false;
    const target = session.state.targets.find((entry) => entry.provider === choice.provider);
    if (!target?.models.some((entry) => entry.id === choice.model)) return false;
    const picked = {
      provider: choice.provider,
      model: choice.model,
      thinkingOptionId: session.state.effort ? choice.thinkingOptionId : null,
    };
    this.update(session, picked);
    await this.ports.remember(picked);
    return true;
  }

  /** The previewed picture, for the person's chat draft. */
  takePicture(): ReturnType<Images["encode"]> | null {
    const session = this.editing();
    if (!session?.state.attach || session.showing !== "picture" || !session.picture) return null;
    return this.ports.images.encode(session.picture.bitmap);
  }

  useText(): void {
    const session = this.editing();
    if (!session?.selected) return;
    session.showing = "text";
    this.update(session, { notice: null, answer: null });
  }

  /** A rectangle dragged on the frozen screen, in overlay units. */
  selectRegion(rect: Rect): void {
    const session = this.editing();
    if (!session?.screen) return;
    const { bitmap, scale } = session.screen;
    const area = clipRect(
      {
        x: rect.x * scale,
        y: rect.y * scale,
        width: rect.width * scale,
        height: rect.height * scale,
      },
      bitmap.width,
      bitmap.height,
    );
    if (!area) return;
    this.setPicture(session, crop(bitmap, area), "Screen region", {
      x: area.x / scale,
      y: area.y / scale,
      width: area.width / scale,
      height: area.height / scale,
    });
    this.update(session, { notice: null, answer: null });
  }

  async pickWindow(id: number): Promise<void> {
    const session = this.editing();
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
      const { width, height } = session.display;
      const screen = { x: 0, y: 0, width, height };
      const shown = session.state.windows.find((window) => window.id === id);
      const rect = fitInside(bitmap, shown?.rect ?? screen, session.display);
      this.setPicture(session, bitmap, target.app, rect);
      this.update(session, { notice: rects.length ? "hidden-areas" : null });
    });
  }

  /** The person's own black-out, in picture pixels. */
  blackOut(rect: Rect): void {
    const session = this.editing();
    if (!session?.picture || session.showing !== "picture") return;
    blackOut(session.picture.bitmap, [rect]);
    this.update(session, {});
  }

  remove(): void {
    const session = this.editing();
    if (!session) return;
    if (session.showing === "text") session.selected = null;
    else session.picture = null;
    session.showing = null;
    this.update(session, {
      textAvailable: Boolean(session.selected),
      notice: null,
      answer: null,
    });
  }

  async send(input: { question: string; text?: string }): Promise<void> {
    const session = this.editing();
    if (!session?.showing) return;
    const { provider, model, thinkingOptionId } = session.state;
    if (!provider || !model) return;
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
    const effort = thinkingOptionId ? { thinkingOptionId } : {};
    session.sent = { provider, model, ...effort, ...content };
    this.update(session, { turns: [] });
    await this.ask(session, input.question, () =>
      this.ports.remember({ provider, model, thinkingOptionId }),
    );
  }

  /** Another question about the same capture, to the same model. */
  async followUp(question: string): Promise<void> {
    const session = this.idle();
    if (!session?.sent || !question.trim()) return;
    if (session.state.turns.length && !session.state.followUps) return;
    await this.ask(session, question);
  }

  private async ask(
    session: Session,
    question: string,
    before?: () => Promise<void>,
  ): Promise<void> {
    const { turns } = session.state;
    this.update(session, { busy: "sending", question, answer: null, notice: null });
    try {
      await before?.();
      session.abort.signal.throwIfAborted();
      const history = turns.slice(-SCREEN_ASK_MAX_HISTORY);
      const answer = await this.ports.host.ask(
        { ...session.sent!, question, ...(history.length ? { history } : {}) },
        session.abort.signal,
      );
      this.update(session, {
        answer,
        turns: [...turns, { question, answer }],
        question: null,
        busy: null,
      });
    } catch {
      this.update(session, { busy: null, notice: "answer-failed" });
    }
  }

  /**
   * The chat window has taken over from the overlay. The picture of the whole screen is
   * dropped; only what was sent stays.
   */
  keepChat(): void {
    const session = this.session;
    if (!session?.sent) return;
    session.chatting = true;
    session.screen?.bitmap.data.fill(0);
    session.screen = null;
    this.update(session, { frozen: null, windows: [] });
  }

  chatting(): boolean {
    return this.session?.chatting === true;
  }

  /** Drops everything captured and cancels anything in flight. */
  close(): void {
    const session = this.session;
    if (!session) return;
    this.session = null;
    session.abort.abort();
    session.picture?.bitmap.data.fill(0);
    session.screen?.bitmap.data.fill(0);
    session.screen = null;
    session.picture = null;
    session.selected = null;
    session.sent = null;
    session.state = emptyState();
  }

  private idle(): Session | null {
    return this.session && !this.session.state.busy && !this.opening ? this.session : null;
  }

  /** The session, while the overlay may still change what will be sent. */
  private editing(): Session | null {
    const session = this.idle();
    return session && !session.chatting ? session : null;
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
  private async redact(bitmap: Bitmap, frame: Frame, all: ScreenWindow[]): Promise<number> {
    const { excludedApps } = await this.ports.settings();
    const inPicture = (rect: Rect, margin = 0) =>
      toPictureRect(rect, frame.origin, frame.scale, margin);
    const windows = all.filter((window) =>
      clipRect(inPicture(window.rect), bitmap.width, bitmap.height),
    );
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

  private setPicture(session: Session, bitmap: Bitmap, source: string, rect: Rect): void {
    session.picture?.bitmap.data.fill(0);
    session.picture = { bitmap: this.ports.images.fit(bitmap), source, rect };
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
        rect: picture.rect,
      };
    session.state = { ...session.state, ...change, capture };
    this.ports.changed(session.state);
  }
}
