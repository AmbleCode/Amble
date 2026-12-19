// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { randomUUID } from "node:crypto";
import {
  MEMORY_FACT_MAX_LENGTH,
  MEMORY_MAX_ACTIVE_FACTS,
  MEMORY_MAX_ARCHIVED_FACTS,
  MEMORY_MAX_ID_LENGTH,
  MEMORY_MAX_SPACE_ID_LENGTH,
  MemoryDocSchema,
  MemoryFactTextSchema,
  docKey,
  type MemoryDoc,
  type MemoryFact,
  type MemoryFactSource,
  type MemoryScope,
} from "./contracts.js";
import { recallMemoryFromDocs, type MemoryAsker, type MemoryRecall } from "./notes.js";

export type {
  MemoryDoc,
  MemoryDocIdentity,
  MemoryFact,
  MemoryFactSource,
  MemoryScope,
} from "./contracts.js";
export {
  MEMORY_FACT_MAX_LENGTH,
  MEMORY_MAX_ACTIVE_FACTS,
  MEMORY_MAX_ARCHIVED_FACTS,
  MEMORY_MAX_ID_LENGTH,
  MEMORY_MAX_SPACE_ID_LENGTH,
  MemoryDocSchema,
  MemoryFactSchema,
  MemoryFactTextSchema,
  MemoryScopeSchema,
  docKey,
} from "./contracts.js";
export {
  parseMemoryMarkdown,
  recallMemory,
  recallMemoryFromDocs,
  renderMemoryMarkdown,
  type MemoryAsker,
  type MemoryRecall,
  type RecallMemoryFromDocsInput,
  type RecallMemoryInput,
} from "./notes.js";
export {
  BotMemoryStoreError,
  MEMORY_DOC_MAX_FILE_BYTES,
  createBotMemoryStore,
  type BotMemoryStore,
  type BotMemoryStoreErrorCode,
  type BotMemorySummary,
} from "./store.js";

export interface BotMemoryServiceOptions {
  store: import("./store.js").BotMemoryStore;
  now?: () => number;
  newId?: () => string;
}

export interface RememberMemoryInput {
  botId: string;
  spaceId: string | null;
  scope: MemoryScope;
  text: string;
  source?: MemoryFactSource;
}

export interface RememberMemoryResult {
  fact: MemoryFact;
  created: boolean;
}

export interface MemoryFactTarget {
  botId: string;
  spaceId: string | null;
  scope: MemoryScope;
  id: string;
}

export interface EditMemoryInput extends MemoryFactTarget {
  text: string;
}

export interface RecallMemoryQuery {
  asker: MemoryAsker;
  query?: string;
  budgetChars: number;
  limit?: number;
}

export interface BotMemoryService {
  docKey(identity: { botId: string; spaceId: string | null; scope: MemoryScope }): string;
  remember(input: RememberMemoryInput): Promise<RememberMemoryResult>;
  edit(input: EditMemoryInput): Promise<MemoryFact | null>;
  archive(input: MemoryFactTarget): Promise<MemoryFact | null>;
  restore(input: MemoryFactTarget): Promise<MemoryFact | null>;
  forget(input: MemoryFactTarget): Promise<boolean>;
  recall(input: RecallMemoryQuery): Promise<MemoryRecall>;
}

export type BotMemoryServiceErrorCode =
  | "invalid_identity"
  | "invalid_text"
  | "invalid_source"
  | "limit"
  | "duplicate"
  | "corrupt";

export class BotMemoryServiceError extends Error {
  constructor(readonly code: BotMemoryServiceErrorCode) {
    super(code);
    this.name = "BotMemoryServiceError";
  }
}

function identityKey(input: {
  botId: string;
  spaceId: string | null;
  scope: MemoryScope;
}): string {
  const { botId, spaceId, scope } = input;
  if (
    typeof botId !== "string" ||
    botId.trim().length === 0 ||
    botId.length > MEMORY_MAX_ID_LENGTH
  ) {
    throw new BotMemoryServiceError("invalid_identity");
  }
  if (scope !== "isolated" && scope !== "shared") {
    throw new BotMemoryServiceError("invalid_identity");
  }
  if (scope === "shared") {
    if (
      typeof spaceId !== "string" ||
      spaceId.trim().length === 0 ||
      spaceId.length > MEMORY_MAX_SPACE_ID_LENGTH
    ) {
      throw new BotMemoryServiceError("invalid_identity");
    }
  } else if (
    spaceId !== null &&
    (typeof spaceId !== "string" ||
      spaceId.length === 0 ||
      spaceId.length > MEMORY_MAX_SPACE_ID_LENGTH)
  ) {
    throw new BotMemoryServiceError("invalid_identity");
  }
  return docKey({ botId, spaceId, scope });
}

function cleanText(input: string): string {
  if (typeof input !== "string") throw new BotMemoryServiceError("invalid_text");
  const trimmed = input.trim();
  if (trimmed.length > MEMORY_FACT_MAX_LENGTH) {
    throw new BotMemoryServiceError("invalid_text");
  }
  const parsed = MemoryFactTextSchema.safeParse(trimmed);
  if (!parsed.success) throw new BotMemoryServiceError("invalid_text");
  return parsed.data;
}

export function createBotMemoryService(options: BotMemoryServiceOptions): BotMemoryService {
  const { store } = options;
  const now = options.now ?? Date.now;
  const newId = options.newId ?? (() => randomUUID());

  async function loadDoc(
    key: string,
    identity: { botId: string; spaceId: string | null; scope: MemoryScope },
  ): Promise<MemoryDoc | null> {
    const doc = await store.load(key);
    if (!doc) return null;
    const consistent =
      doc.botId === identity.botId &&
      doc.scope === identity.scope &&
      (identity.scope !== "shared" || doc.spaceId === identity.spaceId);
    if (
      !consistent ||
      docKey({ botId: doc.botId, spaceId: doc.spaceId, scope: doc.scope }) !== key
    ) {
      throw new BotMemoryServiceError("corrupt");
    }
    return doc;
  }

  async function loadOrCreate(
    key: string,
    identity: { botId: string; spaceId: string | null; scope: MemoryScope },
  ): Promise<MemoryDoc> {
    const existing = await loadDoc(key, identity);
    if (existing) return existing;
    return {
      version: 1,
      botId: identity.botId,
      spaceId: identity.scope === "shared" ? identity.spaceId : null,
      scope: identity.scope,
      facts: [],
      archived: [],
    };
  }

  async function save(key: string, doc: MemoryDoc): Promise<void> {
    const parsed = MemoryDocSchema.safeParse(doc);
    if (!parsed.success) throw new BotMemoryServiceError("corrupt");
    await store.save(key, parsed.data);
  }

  return {
    docKey(identity) {
      return identityKey(identity);
    },

    async remember(input) {
      const key = identityKey(input);
      const text = cleanText(input.text);
      const identity = { botId: input.botId, spaceId: input.spaceId, scope: input.scope };
      const doc = await loadOrCreate(key, identity);
      const existing = doc.facts.find(
        (fact) => fact.archivedAt === undefined && fact.text === text,
      );
      if (existing) return { fact: existing, created: false };
      if (doc.facts.length >= MEMORY_MAX_ACTIVE_FACTS) {
        throw new BotMemoryServiceError("limit");
      }
      if (
        input.source !== undefined &&
        input.source !== "owner" &&
        input.source !== "bot" &&
        input.source !== "import"
      ) {
        throw new BotMemoryServiceError("invalid_source");
      }
      const timestamp = now();
      const fact: MemoryFact = {
        id: newId(),
        text,
        createdAt: timestamp,
        updatedAt: timestamp,
        ...(input.source !== undefined ? { source: input.source } : {}),
      };
      if ([...doc.facts, ...doc.archived].some((entry) => entry.id === fact.id)) {
        throw new BotMemoryServiceError("duplicate");
      }
      const next: MemoryDoc = { ...doc, facts: [...doc.facts, fact] };
      await save(key, next);
      return { fact, created: true };
    },

    async edit(input) {
      const key = identityKey(input);
      const identity = { botId: input.botId, spaceId: input.spaceId, scope: input.scope };
      const doc = await loadDoc(key, identity);
      if (!doc) return null;
      const text = cleanText(input.text);
      const index = doc.facts.findIndex((fact) => fact.id === input.id);
      if (index < 0) return null;
      const current = doc.facts[index];
      if (!current) return null;
      if (current.text === text) return current;
      if (doc.facts.some((fact, position) => position !== index && fact.text === text)) {
        throw new BotMemoryServiceError("duplicate");
      }
      const updated: MemoryFact = { ...current, text, updatedAt: now() };
      const facts = doc.facts.slice();
      facts[index] = updated;
      await save(key, { ...doc, facts });
      return updated;
    },

    async archive(input) {
      const key = identityKey(input);
      const identity = { botId: input.botId, spaceId: input.spaceId, scope: input.scope };
      const doc = await loadDoc(key, identity);
      if (!doc) return null;
      const index = doc.facts.findIndex((fact) => fact.id === input.id);
      if (index < 0) return null;
      const current = doc.facts[index];
      if (!current) return null;
      const timestamp = now();
      const archivedFact: MemoryFact = {
        ...current,
        updatedAt: timestamp,
        archivedAt: timestamp,
      };
      const facts = doc.facts.filter((_, position) => position !== index);
      const archived = doc.archived.slice();
      if (archived.length >= MEMORY_MAX_ARCHIVED_FACTS) {
        let oldest = 0;
        for (let i = 1; i < archived.length; i += 1) {
          const candidate = archived[i];
          const currentOldest = archived[oldest];
          if (
            candidate &&
            currentOldest &&
            (candidate.archivedAt ?? 0) < (currentOldest.archivedAt ?? 0)
          ) {
            oldest = i;
          }
        }
        archived.splice(oldest, 1);
      }
      archived.push(archivedFact);
      await save(key, { ...doc, facts, archived });
      return archivedFact;
    },

    async restore(input) {
      const key = identityKey(input);
      const identity = { botId: input.botId, spaceId: input.spaceId, scope: input.scope };
      const doc = await loadDoc(key, identity);
      if (!doc) return null;
      const index = doc.archived.findIndex((fact) => fact.id === input.id);
      if (index < 0) return null;
      if (doc.facts.length >= MEMORY_MAX_ACTIVE_FACTS) {
        throw new BotMemoryServiceError("limit");
      }
      const current = doc.archived[index];
      if (!current) return null;
      if (doc.facts.some((fact) => fact.text === current.text)) {
        throw new BotMemoryServiceError("duplicate");
      }
      const restored: MemoryFact = {
        id: current.id,
        text: current.text,
        createdAt: current.createdAt,
        updatedAt: now(),
        ...(current.source !== undefined ? { source: current.source } : {}),
      };
      const facts = [...doc.facts, restored];
      const archived = doc.archived.filter((_, position) => position !== index);
      await save(key, { ...doc, facts, archived });
      return restored;
    },

    async forget(input) {
      const key = identityKey(input);
      const identity = { botId: input.botId, spaceId: input.spaceId, scope: input.scope };
      const doc = await loadDoc(key, identity);
      if (!doc) return false;
      const inActive = doc.facts.some((fact) => fact.id === input.id);
      const inArchived = doc.archived.some((fact) => fact.id === input.id);
      if (!inActive && !inArchived) return false;
      const facts = doc.facts.filter((fact) => fact.id !== input.id);
      const archived = doc.archived.filter((fact) => fact.id !== input.id);
      await save(key, { ...doc, facts, archived });
      return true;
    },

    async recall(input) {
      const docs: MemoryDoc[] = [];
      const loaded = new Set<string>();
      const load = async (key: string): Promise<void> => {
        if (loaded.has(key)) return;
        loaded.add(key);
        const doc = await store.load(key);
        if (doc) docs.push(doc);
      };
      await load(docKey({ botId: input.asker.botId, spaceId: null, scope: "isolated" }));
      if (typeof input.asker.spaceId === "string" && input.asker.spaceId.length > 0) {
        const summaries = await store.listSummary();
        for (const summary of summaries) {
          if (
            summary.scope !== "shared" ||
            summary.spaceId === null ||
            summary.spaceId !== input.asker.spaceId
          ) {
            continue;
          }
          await load(
            docKey({
              botId: summary.botId,
              spaceId: summary.spaceId,
              scope: "shared",
            }),
          );
        }
      }
      return recallMemoryFromDocs({
        docs,
        asker: input.asker,
        ...(input.query !== undefined ? { query: input.query } : {}),
        budgetChars: input.budgetChars,
        ...(input.limit !== undefined ? { limit: input.limit } : {}),
      });
    },
  };
}
