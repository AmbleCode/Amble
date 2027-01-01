import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { WORKSPACE_SHARE_MESSAGE_ID_PREFIX } from "@getpaseo/protocol/workspace-share";
import { z } from "zod";

const RecordSchema = z.object({ chats: z.array(z.string()) });

/**
 * Chats somebody other than the owner has steered: a limited device's message or answer, or a
 * message from an agent that is not the owner's own. Amble permissions off never reaches them, so
 * the mark is kept on disk and outlasts a restart.
 */
export class OutsideSteering {
  private readonly chats = new Set<string>();
  /** The saved marks cannot be read, so no chat can be shown to be the owner's alone. */
  private unreadable = false;
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly directory: string) {}

  async load(): Promise<void> {
    try {
      for (const id of RecordSchema.parse(JSON.parse(await readFile(this.file, "utf8"))).chats)
        this.chats.add(id);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") this.unreadable = true;
    }
  }

  private get file(): string {
    return path.join(this.directory, "amble-permissions-steered.json");
  }

  has(agentId: string): boolean {
    return this.unreadable || this.chats.has(agentId);
  }

  mark(agentId: string): void {
    if (this.chats.has(agentId)) return;
    this.chats.add(agentId);
    this.save();
  }

  /**
   * The owner spoke. A turn already running may be the other sender's, so the mark only lifts when
   * the owner's message starts from an idle chat.
   */
  ownerSpoke(agentId: string, turnRunning: boolean): void {
    if (turnRunning || !this.chats.delete(agentId)) return;
    this.save();
  }

  /** Settles once every mark made so far is on disk. */
  saved(): Promise<void> {
    return this.writing;
  }

  // The mark holds in memory at once; writes follow one at a time.
  private save(): void {
    // A file that could not be read is left as it is: a partial list would unmark the rest.
    if (this.unreadable) return;
    this.writing = this.writing.then(async () => {
      try {
        await mkdir(this.directory, { recursive: true });
        const temporary = `${this.file}.${process.pid}.tmp`;
        await writeFile(temporary, JSON.stringify({ chats: [...this.chats] }), { mode: 0o600 });
        await rename(temporary, this.file);
      } catch {
        // The mark still holds for as long as this host runs.
      }
      return undefined;
    });
  }
}

/** Turns the host starts from words that are not the owner's: chat apps, connected services and shared-link guests. */
const OUTSIDE_MESSAGE_PREFIXES = [
  "channel-",
  "slack-",
  "connector-event-",
  WORKSPACE_SHARE_MESSAGE_ID_PREFIX,
];

export function isOutsideMessageId(clientMessageId: string | undefined): boolean {
  return OUTSIDE_MESSAGE_PREFIXES.some((prefix) => clientMessageId?.startsWith(prefix) === true);
}

const hosts = new WeakMap<object, OutsideSteering>();

/** One record per agent manager, so the session and the agent tools see the same marks. */
export function registerOutsideSteering(manager: object, steering: OutsideSteering): void {
  hosts.set(manager, steering);
}

export function outsideSteeringFor(manager: object): OutsideSteering | undefined {
  return hosts.get(manager);
}
