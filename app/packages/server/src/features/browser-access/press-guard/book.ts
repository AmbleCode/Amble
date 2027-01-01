// Adapted from hermes-conduit-desktop (GuardBook in src/main/sharedBrowserGuard.ts), commit
// cc86cae54b124c5a0247ee65d67c8853e690e04e, Copyright (c) 2026 Eric, MIT.
// See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt. Changed: one record per computer rather
// than per bot, asynchronous storage, and an unreadable file means "ask before every press".
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  GUARD_KINDS,
  OPTIONAL_CARDS,
  PAYMENT_MODES,
  SECRET_FIELD_MODES,
  type GuardKind,
  type GuardLevel,
  type OptionalCard,
  type PaymentMode,
  type SecretField,
  type SecretFieldMode,
} from "./rules.js";

const MAX_ALLOWANCES = 200;
/** How long an "allow once" given after the agent stopped waiting stays good for its next try. */
export const ONCE_LASTS_MS = 10 * 60_000;

const RecordSchema = z.object({
  level: z.enum(["ask", "every", "never"]),
  /** Ask agents in a mode that asks for nothing too. Absent means they are not asked. */
  askUnattended: z.boolean().optional(),
  /** Let an agent answer its own subagents' cards. Absent means only the owner answers. */
  parentAnswers: z.boolean().optional(),
  /** The kinds of card the owner turned off. Absent means every card is asked. */
  unasked: z.array(z.enum(OPTIONAL_CARDS)).optional(),
  password: z.enum(SECRET_FIELD_MODES).optional(),
  code: z.enum(SECRET_FIELD_MODES).optional(),
  payments: z.enum(PAYMENT_MODES).optional(),
  always: z
    .array(
      z.object({
        site: z.string().min(1).max(253),
        kind: z.enum(GUARD_KINDS),
        at: z.number(),
      }),
    )
    .max(MAX_ALLOWANCES),
});
export type PressGuardSettings = z.infer<typeof RecordSchema>;

export class PressGuardBook {
  private settings: PressGuardSettings = { level: "ask", always: [] };
  private readonly chats = new Set<string>();
  private readonly once = new Map<string, number>();
  private writing: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly directory: string,
    private readonly now: () => number = Date.now,
  ) {}

  private get file(): string {
    return path.join(this.directory, "browser-press-guard.json");
  }

  async load(): Promise<void> {
    let value: unknown;
    try {
      value = JSON.parse(await readFile(this.file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      value = null;
    }
    const parsed = RecordSchema.safeParse(value);
    this.settings = parsed.success ? parsed.data : { level: "every", always: [] };
  }

  get(): PressGuardSettings {
    return {
      level: this.settings.level,
      askUnattended: this.askUnattended,
      parentAnswers: this.parentAnswers,
      unasked: OPTIONAL_CARDS.filter((card) => !this.asks(card)),
      password: this.secretField("password"),
      code: this.secretField("code"),
      payments: this.payments,
      always: this.settings.always
        .map((entry) => ({ ...entry }))
        .sort((a, b) => a.site.localeCompare(b.site) || a.kind.localeCompare(b.kind)),
    };
  }

  get level(): GuardLevel {
    return this.settings.level;
  }

  get askUnattended(): boolean {
    return this.settings.askUnattended === true;
  }

  async setAskUnattended(askUnattended: boolean): Promise<PressGuardSettings> {
    await this.save({ ...this.settings, askUnattended });
    return this.get();
  }

  get parentAnswers(): boolean {
    return this.settings.parentAnswers === true;
  }

  async setParentAnswers(parentAnswers: boolean): Promise<PressGuardSettings> {
    await this.save({ ...this.settings, parentAnswers });
    return this.get();
  }

  asks(card: OptionalCard): boolean {
    return this.settings.unasked?.includes(card) !== true;
  }

  async setAsks(card: OptionalCard, ask: boolean): Promise<PressGuardSettings> {
    const others = (this.settings.unasked ?? []).filter((entry) => entry !== card);
    await this.save({ ...this.settings, unasked: ask ? others : [...others, card] });
    return this.get();
  }

  secretField(field: SecretField): SecretFieldMode {
    return this.settings[field] ?? "scripts";
  }

  async setSecretField(field: SecretField, mode: SecretFieldMode): Promise<PressGuardSettings> {
    await this.save({ ...this.settings, [field]: mode });
    return this.get();
  }

  /** Buying, card fields and scripts on payment pages: asked in every mode unless turned off. */
  get payments(): PaymentMode {
    return this.settings.payments ?? "ask";
  }

  async setPayments(payments: PaymentMode): Promise<PressGuardSettings> {
    await this.save({ ...this.settings, payments });
    return this.get();
  }

  /** "Ask for everything" or "Ask for nothing", the password, code and payment choices included. */
  async setAll(ask: boolean): Promise<PressGuardSettings> {
    const mode = ask ? "ask" : "off";
    const unasked: OptionalCard[] = ask ? [] : [...OPTIONAL_CARDS];
    await this.save({ ...this.settings, unasked, password: mode, code: mode, payments: mode });
    return this.get();
  }

  async setLevel(level: GuardLevel): Promise<PressGuardSettings> {
    await this.save({ ...this.settings, level });
    return this.get();
  }

  /** Takes back an "always" for a site. */
  async forget(site: string, kind: GuardKind): Promise<PressGuardSettings> {
    const always = this.settings.always.filter((a) => !(a.site === site && a.kind === kind));
    await this.save({ ...this.settings, always });
    return this.get();
  }

  /** Whether a kind of press on a site goes ahead unasked, for this chat. */
  allowed(agentId: string, site: string, kind: GuardKind): boolean {
    // "Ask before every press" asks whatever was always allowed before.
    if (!site) return false;
    if (this.chats.has(`${agentId}\u001f${site}\u001f${kind}`)) return true;
    return (
      this.settings.level !== "every" &&
      this.settings.always.some((a) => a.site === site && a.kind === kind)
    );
  }

  allowChat(agentId: string, site: string, kind: GuardKind): void {
    if (site) this.chats.add(`${agentId}\u001f${site}\u001f${kind}`);
  }

  async allowAlways(site: string, kind: GuardKind): Promise<void> {
    if (!site || this.settings.always.some((a) => a.site === site && a.kind === kind)) return;
    const always = [...this.settings.always, { site, kind, at: this.now() }].slice(-MAX_ALLOWANCES);
    await this.save({ ...this.settings, always });
  }

  /** One press allowed after the agent stopped waiting: good for its next try, for a while. */
  allowOnce(agentId: string, sign: string): void {
    for (const [id, until] of this.once) if (until < this.now()) this.once.delete(id);
    this.once.set(`${agentId}\u001f${sign}`, this.now() + ONCE_LASTS_MS);
  }

  takeOnce(agentId: string, sign: string): boolean {
    const id = `${agentId}\u001f${sign}`;
    const until = this.once.get(id);
    if (until === undefined) return false;
    this.once.delete(id);
    return until >= this.now();
  }

  private save(settings: PressGuardSettings): Promise<unknown> {
    // Held in memory first: a full disk keeps what was chosen until the daemon quits.
    this.settings = settings;
    const write = this.writing.then(async () => {
      await mkdir(this.directory, { recursive: true });
      const temporary = `${this.file}.${process.pid}.tmp`;
      await writeFile(temporary, JSON.stringify(settings), { mode: 0o600 });
      await rename(temporary, this.file);
      return undefined;
    });
    this.writing = write.catch(() => undefined);
    return write;
  }
}
