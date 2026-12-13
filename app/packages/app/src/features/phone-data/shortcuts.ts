/**
 * Runs a Shortcut through the Shortcuts app's x-callback-url and waits for what it gives back.
 *
 * Includes MIT-licensed work, Copyright (c) 2026 kaishi00. See legal/third-party-notices.txt.
 */
import { PhoneDataError } from "./sources";

export const SHORTCUT_RESULT_HOST = "shortcut-result";
const RUN_TIMEOUT_MS = 170_000;
const RESULT_MAX_CHARS = 4_000;

export function shortcutRunUrl(input: {
  name: string;
  text: string | undefined;
  scheme: string;
  token: string;
}): string {
  const back = (outcome: string) =>
    `${input.scheme}://${SHORTCUT_RESULT_HOST}/${outcome}?token=${input.token}`;
  const pairs: Array<[string, string]> = [["name", input.name]];
  if (input.text) pairs.push(["input", "text"], ["text", input.text]);
  pairs.push(["x-success", back("done")], ["x-cancel", back("cancelled")]);
  pairs.push(["x-error", back("failed")]);
  // Everything but unreserved ASCII is encoded, so a callback's own `?`, `&` and `=` arrive whole.
  const encode = (value: string) =>
    encodeURIComponent(value).replace(
      /[!'()*]/g,
      (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  return `shortcuts://x-callback-url/run-shortcut?${pairs
    .map(([key, value]) => `${key}=${encode(value)}`)
    .join("&")}`;
}

export interface ShortcutCallback {
  token: string | null;
  outcome: "done" | "cancelled" | "failed";
  result: string | null;
}

/** The Shortcuts app's answer, or null when the address is something else. */
export function parseShortcutCallback(url: string): ShortcutCallback | null {
  const match = /^[a-z][a-z0-9+.-]*:\/\/shortcut-result\/([a-z]+)(?:\?(.*))?$/i.exec(url);
  if (!match) return null;
  const query = new URLSearchParams(match[2] ?? "");
  const outcome = match[1] === "done" || match[1] === "cancelled" ? match[1] : "failed";
  return {
    token: query.get("token"),
    outcome,
    result: query.get("result")?.slice(0, RESULT_MAX_CHARS) ?? null,
  };
}

export function createShortcutRunner(options: {
  open(url: string): Promise<unknown>;
  appActive(): boolean;
  scheme: string;
  createToken(): string;
  timeoutMs?: number;
}) {
  const waiting = new Map<string, (answer: ShortcutCallback | null) => void>();
  return {
    run(name: string, text: string | undefined): Promise<string | null> {
      // iOS opens another app only for the app that is on screen.
      if (!options.appActive()) {
        return Promise.reject(new PhoneDataError("not_open", "Open Amble to run this Shortcut."));
      }
      const token = options.createToken();
      return new Promise((resolve, reject) => {
        const finish = (answer: ShortcutCallback | null) => {
          if (!waiting.delete(token)) return;
          clearTimeout(timer);
          if (answer?.outcome === "done") resolve(answer.result);
          else if (answer?.outcome === "cancelled") {
            reject(new PhoneDataError("declined", "The Shortcut was cancelled."));
          } else if (answer) {
            reject(new PhoneDataError("failed", "The Shortcut stopped with an error."));
          } else reject(new PhoneDataError("failed", "Shortcuts did not say how it went."));
        };
        const timer = setTimeout(() => finish(null), options.timeoutMs ?? RUN_TIMEOUT_MS);
        waiting.set(token, finish);
        options.open(shortcutRunUrl({ name, text, scheme: options.scheme, token })).catch(() => {
          clearTimeout(timer);
          waiting.delete(token);
          reject(new PhoneDataError("failed", "The Shortcuts app could not be opened."));
        });
      });
    },
    /** True when the address was a Shortcuts answer, whether or not a run still waits for it. */
    handle(url: string): boolean {
      const answer = parseShortcutCallback(url);
      if (!answer) return false;
      if (answer.token) waiting.get(answer.token)?.(answer);
      return true;
    },
  };
}
