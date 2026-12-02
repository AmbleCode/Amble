import { randomBytes } from "node:crypto";
import {
  PREVIEW_AUTH_EVENT,
  PREVIEW_AUTH_INTENT_PATH,
  PreviewAuthSignalSchema,
  parsePreviewAuthIntent,
  type PreviewAuthCapturedIntent,
  type PreviewAuthSignal,
} from "@getpaseo/protocol/preview-authentication";
import type { PreviewAuthDispatchPort } from "./dispatch-permits.js";
export interface PreviewGuestCompletionGuard {
  assertCurrent?(): void;
  localDeadlineAt?: number;
}

interface Guest {
  getURL(): string;
  executeJavaScript(script: string): Promise<unknown>;
  loadURL(url: string): Promise<unknown>;
}
const DOCUMENT_KEY = "__lyrePreviewAuthDocument";

/** A fixed document event, never a generic privileged app scripting bridge. */
export class PreviewGuestAuthentication {
  private documentId = randomBytes(24).toString("base64url");
  private captured: Promise<PreviewAuthCapturedIntent | null> = Promise.resolve(null);
  private closed = false;
  private intentRevision = 0;
  constructor(
    private guest: Guest,
    private origin: string,
    private dispatch: PreviewAuthDispatchPort,
  ) {}
  private atOrigin() {
    try {
      return !this.closed && new URL(this.guest.getURL()).origin === this.origin;
    } catch {
      return false;
    }
  }
  /** Called only for main-frame policy. A cancelled marker retains its document. */
  intercept(raw: string, mainFrame = true): boolean {
    if (!mainFrame || this.closed) return false;
    let marker = false;
    try {
      const url = new URL(raw);
      marker = url.origin === this.origin && url.pathname === PREVIEW_AUTH_INTENT_PATH;
    } catch {
      return false;
    }
    if (!marker) return false;
    this.intentRevision++;
    const intent = parsePreviewAuthIntent(raw, this.origin);
    if (!intent || !this.atOrigin()) {
      this.captured = Promise.resolve(null);
      return true;
    }
    const documentId = this.documentId;
    this.captured = (async () => {
      try {
        const script = `(() => { if (location.origin !== ${JSON.stringify(this.origin)}) return null; const k=${JSON.stringify(DOCUMENT_KEY)}; if (!window[k]) Object.defineProperty(window,k,{value:${JSON.stringify(randomBytes(24).toString("base64url"))}}); return window[k]; })()`;
        const marked = await this.guest.executeJavaScript(script);
        return typeof marked === "string" &&
          /^[A-Za-z0-9_-]{32,128}$/.test(marked) &&
          this.atOrigin() &&
          this.documentId === documentId
          ? { ...intent, documentId: marked }
          : null;
      } catch {
        return null;
      }
    })();
    return true;
  }
  documentChanged() {
    this.intentRevision++;
    this.documentId = randomBytes(24).toString("base64url");
    this.captured = Promise.resolve(null);
  }
  async intent(): Promise<PreviewAuthCapturedIntent | null> {
    const generation = this.documentId;
    const intent = await this.captured;
    return this.atOrigin() && generation === this.documentId ? intent : null;
  }
  async complete(raw: PreviewAuthSignal, guard: PreviewGuestCompletionGuard = {}): Promise<void> {
    const signal = PreviewAuthSignalSchema.parse(raw);
    const revision = this.intentRevision;
    const captured = await this.intent();
    guard.assertCurrent?.();
    if (
      !captured ||
      captured.appAttemptId !== signal.appAttemptId ||
      (signal.documentId !== undefined && signal.documentId !== captured.documentId)
    )
      throw new Error("PREVIEW_AUTH_CHANGED");
    const generation = this.documentId;
    const deadlineAt = guard.localDeadlineAt ?? signal.deadline.expiresAt;
    const assertCurrent = () => {
      guard.assertCurrent?.();
      if (Date.now() >= deadlineAt) throw new Error("PREVIEW_AUTH_EXPIRED");
      if (
        this.closed ||
        !this.atOrigin() ||
        generation !== this.documentId ||
        revision !== this.intentRevision
      )
        throw new Error("PREVIEW_AUTH_CHANGED");
    };
    assertCurrent();
    let effect: string;
    if (signal.completion.mode === "navigate") {
      const url = new URL(signal.completion.path, this.origin);
      url.searchParams.set("request", signal.appAttemptId);
      url.searchParams.set("outcome", signal.outcome);
      effect = `location.assign(${JSON.stringify(url.href)});`;
    } else {
      const payload = {
        version: 1,
        appAttemptId: signal.appAttemptId,
        outcome: signal.outcome,
        completionPath: signal.completion.path,
      };
      effect = `window.dispatchEvent(new CustomEvent(${JSON.stringify(PREVIEW_AUTH_EVENT)}, { detail: ${JSON.stringify(payload)} }));`;
    }
    const permit = this.dispatch.issue(assertCurrent);
    // The one-use main-process predicate runs when this queued script executes.
    // Both effects share the same document, owner and deadline fence.
    const script = `(() => { if (location.origin !== ${JSON.stringify(this.origin)} || window[${JSON.stringify(DOCUMENT_KEY)}] !== ${JSON.stringify(captured.documentId)}) return "PREVIEW_AUTH_CHANGED"; const gate=window.__lyrePreviewAuthDispatch; if (!gate) return "PREVIEW_AUTH_CHANGED"; const result=gate.consume(${JSON.stringify(permit.id)}); if (result !== "allowed") return result; if (Date.now() >= ${JSON.stringify(deadlineAt)}) return "PREVIEW_AUTH_EXPIRED"; ${effect} return "allowed"; })()`;
    try {
      const delivered = await this.guest.executeJavaScript(script);
      if (delivered === "PREVIEW_AUTH_EXPIRED") throw new Error(delivered);
      if (delivered !== "allowed") throw new Error("PREVIEW_AUTH_CHANGED");
      // Navigation can legitimately retire this document after the fixed effect.
      // The synchronous one-use predicate above is the dispatch linearization point.
      guard.assertCurrent?.();
      this.captured = Promise.resolve(null);
    } finally {
      permit.dispose();
    }
  }
  close() {
    this.closed = true;
    this.intentRevision++;
    this.dispatch.close();
    this.captured = Promise.resolve(null);
  }
}
