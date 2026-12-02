import { z } from "zod";

const key = "amble-shared-app-blocked-senders-v1";
const SenderSchema = z.strictObject({
  serverId: z.string().min(1).max(200),
  daemonPublicKeyB64: z.string().min(1).max(200).optional(),
  label: z.string().max(80),
});
const StateSchema = z.strictObject({
  version: z.literal(1),
  revision: z.number().int().nonnegative().default(0),
  senders: z.array(SenderSchema).max(256),
});
export type BlockedAppSender = z.infer<typeof SenderSchema>;
export function matchesAppSender(
  entry: Pick<BlockedAppSender, "serverId" | "daemonPublicKeyB64">,
  serverId: string,
  daemonPublicKeyB64?: string,
) {
  return entry.daemonPublicKeyB64 && daemonPublicKeyB64
    ? entry.daemonPublicKeyB64 === daemonPublicKeyB64
    : entry.serverId === serverId;
}

/** Device-local recipient choices. No credentials, reports or app content are stored. */
export function createBlockedAppSenders(storage: {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  exclusive?<T>(operation: () => Promise<T>): Promise<T>;
  subscribe?(listener: (raw?: string | null) => void): () => void;
}) {
  let writes = Promise.resolve();
  const listeners = new Set<(senders?: BlockedAppSender[]) => void>();
  const parse = (raw: string | null) => {
    if (raw === null) return StateSchema.parse({ version: 1, senders: [] });
    if (raw.length > 131072) throw new Error("PREVIEW_CREDENTIALS_UNAVAILABLE");
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      throw new Error("PREVIEW_CREDENTIALS_UNAVAILABLE");
    }
    const parsed = StateSchema.safeParse(value);
    if (!parsed.success) throw new Error("PREVIEW_CREDENTIALS_UNAVAILABLE");
    return parsed.data;
  };
  const read = () =>
    storage
      .getItem(key)
      .then(parse)
      .catch(() => {
        throw new Error("PREVIEW_CREDENTIALS_UNAVAILABLE");
      });
  const update = (change: (senders: BlockedAppSender[]) => BlockedAppSender[]) => {
    const perform = async () => {
      const previous = await read();
      const senders = change(previous.senders);
      const parsed = StateSchema.safeParse({
        version: 1,
        revision: previous.revision + 1,
        senders,
      });
      if (!parsed.success) throw new Error("PREVIEW_ACCESS_DENIED");
      const state = parsed.data;
      const raw = JSON.stringify(state);
      if (raw.length > 131072) throw new Error("PREVIEW_ACCESS_DENIED");
      await storage.setItem(key, raw).catch(() => {
        throw new Error("PREVIEW_SECURE_STORAGE_UNAVAILABLE");
      });
      // Publish only after durable storage. Consumers own their unsubscribe.
      listeners.forEach((listener) => listener(state.senders));
    };
    const operation = writes.then(() =>
      storage.exclusive ? storage.exclusive(perform) : perform(),
    );
    writes = operation.catch(() => undefined);
    return operation;
  };
  return {
    async revision() {
      return (await read()).revision;
    },
    async list() {
      return (await read()).senders;
    },
    async blocked(serverId: string, daemonPublicKeyB64?: string) {
      return (await read()).senders.some((entry) =>
        matchesAppSender(entry, serverId, daemonPublicKeyB64),
      );
    },
    block(sender: BlockedAppSender) {
      const result = SenderSchema.safeParse(sender);
      if (!result.success) throw new Error("PREVIEW_ACCESS_DENIED");
      const parsed = result.data;
      return update((senders) => [
        ...senders.filter(
          (entry) => !matchesAppSender(entry, parsed.serverId, parsed.daemonPublicKeyB64),
        ),
        parsed,
      ]);
    },
    unblock(serverId: string, daemonPublicKeyB64?: string) {
      return update((senders) =>
        senders.filter((entry) => !matchesAppSender(entry, serverId, daemonPublicKeyB64)),
      );
    },
    async reset() {
      const perform = async () => {
        await storage
          .setItem(key, JSON.stringify({ version: 1, revision: 0, senders: [] }))
          .catch(() => {
            throw new Error("PREVIEW_SECURE_STORAGE_UNAVAILABLE");
          });
        listeners.forEach((listener) => listener([]));
      };
      const operation = writes.then(() =>
        storage.exclusive ? storage.exclusive(perform) : perform(),
      );
      writes = operation.catch(() => undefined);
      return operation;
    },
    subscribe(listener: (senders?: BlockedAppSender[]) => void) {
      listeners.add(listener);
      const unsubscribe = storage.subscribe?.((raw) => {
        try {
          listener(raw === undefined ? undefined : parse(raw).senders);
        } catch {
          listener();
        }
      });
      return () => {
        listeners.delete(listener);
        unsubscribe?.();
      };
    },
  };
}

/** Watches this identity during admission, including block then unblock races. */
export function observeAppSender(
  blocks: ReturnType<typeof createBlockedAppSenders>,
  serverId: string,
  daemonPublicKeyB64?: string,
) {
  let retired = false;
  const off = blocks.subscribe((senders) => {
    if (!senders || senders.some((entry) => matchesAppSender(entry, serverId, daemonPublicKeyB64)))
      retired = true;
  });
  return {
    async check() {
      if ((await blocks.blocked(serverId, daemonPublicKeyB64)) || retired)
        throw new Error("PREVIEW_ACCESS_DENIED");
    },
    close: off,
  };
}
