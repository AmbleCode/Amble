import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Where the bot can reach a Teams conversation without an inbound activity: Teams only lets a bot
 * message a conversation it has a reference for (service URL plus conversation id), and a reference
 * is learned from an activity a person sent. The restart "back online" notice needs one per home
 * channel, so references of conversations that passed access control are kept across restarts.
 * Restart notices go to the stored home channel.
 */
export interface TeamsConversationReference {
  conversationId: string;
  serviceUrl: string;
  conversationType?: "channel" | "groupChat" | "personal";
}

export interface TeamsReferenceStore {
  get(channelId: string): Promise<TeamsConversationReference | undefined>;
  /** Remember a reference; nothing is written when it did not change. */
  remember(channelId: string, reference: TeamsConversationReference): Promise<void>;
}

const MAX_REFERENCES = 256;
const MESSAGE_SUFFIX = /;messageid=.*$/u;

function parseEntry(item: unknown): [string, TeamsConversationReference] | undefined {
  if (!Array.isArray(item) || typeof item[0] !== "string") return undefined;
  const value = item[1] as Partial<TeamsConversationReference> | null;
  if (typeof value?.conversationId !== "string" || typeof value.serviceUrl !== "string")
    return undefined;
  return [
    item[0],
    {
      conversationId: value.conversationId,
      serviceUrl: value.serviceUrl,
      ...(value.conversationType ? { conversationType: value.conversationType } : {}),
    },
  ];
}

export function createTeamsReferenceStore(options: { file: string }): TeamsReferenceStore {
  let loaded: Promise<Map<string, TeamsConversationReference>> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const load = () =>
    (loaded ??= readFile(options.file, "utf8")
      .then((text) => {
        const parsed: unknown = JSON.parse(text);
        const entries = Array.isArray(parsed) ? parsed.map(parseEntry) : [];
        return new Map(entries.filter((entry) => entry !== undefined));
      })
      // A missing or damaged file is a lost cache: references are learned again from messages.
      .catch(() => new Map<string, TeamsConversationReference>()));
  async function save(map: Map<string, TeamsConversationReference>): Promise<void> {
    try {
      await mkdir(path.dirname(options.file), { recursive: true });
      const temp = `${options.file}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify([...map]), { mode: 0o600 });
      await rename(temp, options.file);
      await chmod(options.file, 0o600).catch(() => undefined);
    } catch {
      // Best effort: the notice falls back to the refusal path when no reference is known.
    }
  }
  return {
    get: async (channelId) => (await load()).get(channelId),
    remember(channelId, reference) {
      const task = queue.then(async (): Promise<void> => {
        const map = await load();
        const normalized = {
          ...reference,
          conversationId: reference.conversationId.replace(MESSAGE_SUFFIX, ""),
        };
        const current = map.get(channelId);
        if (
          current?.conversationId === normalized.conversationId &&
          current.serviceUrl === normalized.serviceUrl &&
          current.conversationType === normalized.conversationType
        )
          return undefined;
        map.delete(channelId);
        map.set(channelId, normalized);
        while (map.size > MAX_REFERENCES) map.delete(map.keys().next().value as string);
        return save(map);
      });
      queue = task.catch(() => undefined);
      return task;
    },
  };
}
