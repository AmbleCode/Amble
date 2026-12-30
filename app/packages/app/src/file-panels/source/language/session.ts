import {
  LANGUAGE_DOCUMENT_MAX_CHARS,
  type LanguageServiceRequest,
  type LanguageServiceResult,
} from "@getpaseo/protocol/language-services";

export type LanguageServiceSend = (
  input: Omit<LanguageServiceRequest, "type" | "requestId">,
) => Promise<LanguageServiceResult>;

export type LanguageAction = "completion" | "hover" | "definition" | "references" | "diagnostics";

export type LanguageStatus = Pick<
  LanguageServiceResult,
  "state" | "basic" | "server" | "lookedFor"
>;

/**
 * One editor's conversation with the host about one file. The host keeps the last text it was sent,
 * so a later request carries one splice, or nothing when the text has not changed.
 */
export class LanguageSession {
  private status: LanguageStatus = { state: "checking" };
  private readonly listeners = new Set<() => void>();
  private sent: { version: number; content: string } | null = null;
  private version = 0;

  constructor(private readonly options: { send: LanguageServiceSend; cwd: string; path: string }) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): LanguageStatus => this.status;

  /** Whether a request for this action can return anything. */
  answers(action: LanguageAction): boolean {
    if (this.status.state === "ready" || this.status.state === "error") return true;
    return this.status.basic === true && (action === "diagnostics" || action === "definition");
  }

  refresh = (): Promise<void> => this.control("status");
  allow = (): Promise<void> => this.control("allow", this.status.server?.executable);
  forget = (): Promise<void> => this.control("forget");

  async query(
    action: LanguageAction,
    content: string,
    position?: { line: number; character: number },
  ): Promise<LanguageServiceResult | null> {
    if (!this.answers(action) || content.length > LANGUAGE_DOCUMENT_MAX_CHARS) return null;
    const { cwd, path } = this.options;
    const input = { cwd, path, action, ...(position ? { position } : {}) };
    try {
      let result = await this.options.send({ ...input, document: this.document(content) });
      if (result.state === "content_needed") {
        this.sent = null;
        result = await this.options.send({ ...input, document: this.document(content) });
      }
      if (result.state !== "content_needed") this.publish(result);
      return result;
    } catch {
      // A dropped connection loses whatever the host held.
      this.sent = null;
      return null;
    }
  }

  private async control(action: "status" | "allow" | "forget", executable?: string) {
    const { cwd, path, send } = this.options;
    try {
      this.publish(await send({ cwd, path, action, ...(executable ? { executable } : {}) }));
    } catch {
      this.publish({ state: "error" });
    }
  }

  private document(content: string): NonNullable<LanguageServiceRequest["document"]> {
    const previous = this.sent;
    if (previous?.content === content) return { version: previous.version };
    this.version += 1;
    this.sent = { version: this.version, content };
    if (!previous) return { version: this.version, content };
    return {
      version: this.version,
      change: { baseVersion: previous.version, ...splice(previous.content, content) },
    };
  }

  private publish({ state, basic, server, lookedFor }: LanguageServiceResult): void {
    const next = { state, basic, server: server ?? this.status.server, lookedFor };
    if (state === "missing" || state === "unsupported") next.server = undefined;
    if (JSON.stringify(next) === JSON.stringify(this.status)) return;
    this.status = next;
    for (const listener of this.listeners) listener();
  }
}

/** The smallest single replacement that turns one text into the other. */
export function splice(before: string, after: string) {
  let from = 0;
  const shortest = Math.min(before.length, after.length);
  while (from < shortest && before[from] === after[from]) from += 1;
  let tail = 0;
  while (
    tail < shortest - from &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail += 1;
  return { from, to: before.length - tail, insert: after.slice(from, after.length - tail) };
}
