// Shared chats this device has joined. Whoever holds a link's secret can use it, so it is kept
// where the platform keeps this app's other secrets.
import { OwnerLanOfferSchema } from "@getpaseo/protocol/owner-lan";
import { RemoteOfferSchema } from "@getpaseo/protocol/remote-access";
import { z } from "zod";

export const SavedSharedChatSchema = z.object({
  shareId: z.string(),
  secret: z.string(),
  relay: RemoteOfferSchema.optional(),
  lan: OwnerLanOfferSchema.optional(),
  workspaceLabel: z.string(),
  title: z.string(),
  /** The sharing computer's display name; absent from older computers. */
  computerName: z.string().optional(),
  expiresAt: z.number(),
  /** The name this guest chose. */
  name: z.string().optional(),
  ended: z.enum(["ended", "expired"]).optional(),
});

export type SavedSharedChat = z.infer<typeof SavedSharedChatSchema>;

const LIMIT = 32;

export interface SecretStorage {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
}

export function createSavedChats(storage: SecretStorage) {
  let queue: Promise<unknown> = Promise.resolve();
  async function list(): Promise<SavedSharedChat[]> {
    const raw = await storage.read();
    if (!raw) return [];
    try {
      return z.array(SavedSharedChatSchema).parse(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  function change(update: (chats: SavedSharedChat[]) => SavedSharedChat[]) {
    const next = queue.then(async () =>
      storage.write(JSON.stringify(update(await list()).slice(-LIMIT))),
    );
    queue = next.catch(() => undefined);
    return next;
  }
  return {
    list,
    /** Fails if this device cannot keep a link, before it is opened. */
    async assertWritable() {
      await change((chats) => chats);
    },
    save: (chat: SavedSharedChat) =>
      change((chats) => [...chats.filter((saved) => saved.shareId !== chat.shareId), chat]),
    update: (shareId: string, patch: Partial<SavedSharedChat>) =>
      change((chats) =>
        chats.map((chat) => (chat.shareId === shareId ? { ...chat, ...patch } : chat)),
      ),
    remove: (shareId: string) =>
      change((chats) => chats.filter((chat) => chat.shareId !== shareId)),
  };
}

export type SavedChats = ReturnType<typeof createSavedChats>;
