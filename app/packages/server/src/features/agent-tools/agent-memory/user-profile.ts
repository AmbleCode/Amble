import { z } from "zod";
import {
  AgentMemoryError,
  assertMemoryAccess,
  memoryDigest,
  MemoryEntrySchema,
  type MemoryAccess,
  type MemoryEntry,
  type MemoryConsent,
  type MemoryProposal,
  type MemorySnapshot,
} from "../../knowledge-and-memory/project-lessons/index.js";

export const UserProfileStateSchema = z.strictObject({
  version: z.literal(1),
  revision: z.number().int().safe().nonnegative(),
  consent: z.strictObject({
    enabled: z.boolean(),
    sessionSnapshot: z.boolean(),
    revision: z.number().int().safe().nonnegative(),
  }),
  entries: z.array(MemoryEntrySchema).max(40),
  applications: z.array(z.strictObject({ id: z.string(), digest: z.string() })).max(128),
});
const ProfileSchema = UserProfileStateSchema;
/** Provenance marker for a fact the Owner wrote in the Memory page (not a conversation). */
export const OWNER_FACT_PROJECT = "owner-entered";
export interface UserProfileView {
  revision: string;
  consent: UserProfileState["consent"];
  entries: MemoryEntry[];
}
export type UserProfileState = z.infer<typeof UserProfileStateSchema>;
export interface UserProfilePersistence {
  load(ownerId: string): Promise<unknown | null>;
  /** Host-private account storage, atomic compare-and-swap. No project directory fallback. */
  save(
    ownerId: string,
    next: UserProfileState,
    expectedRevision: number,
    authorizeWrite: () => Promise<void>,
  ): Promise<void>;
}
/** Separate profile scope. Consent changes are owner-only and never agent tools. */
export class UserProfileMemory {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly persistence: UserProfilePersistence) {}
  private async load(access: MemoryAccess, allowOff = false): Promise<UserProfileState> {
    const current = async () => {
      if (!allowOff) await assertMemoryAccess(access);
      else if (
        !access ||
        access.actor !== "owner" ||
        !access.ownerId ||
        !(await access.authorize())
      )
        throw new AgentMemoryError("DENIED");
    };
    await current();
    if (access.scope.kind !== "user" || access.scope.ownerId !== access.ownerId)
      throw new AgentMemoryError("DENIED");
    const parsed = ProfileSchema.safeParse(
      (await this.persistence.load(access.ownerId)) ?? {
        version: 1,
        revision: 0,
        consent: { enabled: false, sessionSnapshot: false, revision: 0 },
        entries: [],
        applications: [],
      },
    );
    await current();
    if (
      !parsed.success ||
      new Set(parsed.data.entries.map((row) => row.id)).size !== parsed.data.entries.length ||
      new Set(parsed.data.applications.map((row) => row.id)).size !==
        parsed.data.applications.length
    )
      throw new AgentMemoryError("UNAVAILABLE");
    return parsed.data;
  }
  async readConsent(access: MemoryAccess): Promise<MemoryConsent> {
    const state = await this.load(access, access.actor === "owner");
    return { ...state.consent, revision: String(state.consent.revision) };
  }
  async readMemory(access: MemoryAccess): Promise<MemorySnapshot> {
    const state = await this.load(access);
    if (!state.consent.enabled) throw new AgentMemoryError("CONSENT_REQUIRED");
    return { revision: String(state.revision), enabled: true, entries: state.entries };
  }
  /** Explicit host UI action, expected consent revision from the displayed state. */
  setConsent(
    access: MemoryAccess,
    consent: { enabled: boolean; sessionSnapshot: boolean },
    expectedRevision: string,
  ) {
    const operation = this.tail.then(async () => {
      if (access.actor !== "owner") throw new AgentMemoryError("DENIED");
      const state = await this.load(access, !consent.enabled);
      if (String(state.consent.revision) !== expectedRevision)
        throw new AgentMemoryError("CONFLICT");
      const parsed = ProfileSchema.shape.consent.omit({ revision: true }).safeParse(consent);
      if (!parsed.success) throw new AgentMemoryError("INVALID");
      const next = {
        ...state,
        revision: state.revision + 1,
        consent: { ...parsed.data, revision: state.consent.revision + 1 },
      };
      const authorizeWrite = async () => {
        if (consent.enabled) await assertMemoryAccess(access);
        else if (!(await access.authorize())) throw new AgentMemoryError("DENIED");
      };
      await authorizeWrite();
      await this.persistence.save(access.ownerId, next, state.revision, authorizeWrite);
      if (consent.enabled) await assertMemoryAccess(access);
      else if (!(await access.authorize())) throw new AgentMemoryError("DENIED");
      return { ...next.consent, revision: String(next.consent.revision) };
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  /**
   * Owner management view: every fact including paused ones, whatever the consent state. Owner
   * access only; an agent access is denied before the store is read.
   */
  async readForOwner(access: MemoryAccess): Promise<UserProfileView> {
    const state = await this.load(access, true);
    return { revision: String(state.revision), consent: state.consent, entries: state.entries };
  }
  /**
   * Owner adds or edits one fact directly (the Owner is the author, so no proposal or evidence
   * from a conversation). Saving is the Owner's explicit decision to share, so it also turns the
   * profile's sharing on. Entry revision is compare-and-swap; edits keep the original provenance.
   */
  ownerSave(
    access: MemoryAccess,
    input: {
      id: string;
      title: string;
      text: string;
      enabled: boolean;
      expectedRevision: string | null;
    },
  ) {
    const operation = this.tail.then(async () => {
      if (access.actor !== "owner") throw new AgentMemoryError("DENIED");
      const state = await this.load(access, true);
      const previous = state.entries.find((row) => row.id === input.id);
      if (
        input.expectedRevision === null ? previous : previous?.revision !== input.expectedRevision
      )
        throw new AgentMemoryError("CONFLICT");
      if (!previous && state.entries.length >= 40) throw new AgentMemoryError("LIMIT");
      const revision = memoryDigest({
        id: input.id,
        text: input.text,
        enabled: input.enabled,
        revision: state.revision + 1,
      });
      const parsed = MemoryEntrySchema.safeParse({
        id: input.id,
        title: input.title,
        text: input.text,
        enabled: input.enabled,
        revision,
        evidence: previous?.evidence ?? [
          {
            kind: "manual-decision",
            projectId: OWNER_FACT_PROJECT,
            decisionId: input.id,
            revision,
          },
        ],
      });
      if (!parsed.success) throw new AgentMemoryError("INVALID");
      const entries = previous
        ? state.entries.map((row) => (row.id === input.id ? parsed.data : row))
        : [...state.entries, parsed.data];
      const consentOn = state.consent.enabled && state.consent.sessionSnapshot;
      const next: UserProfileState = {
        ...state,
        revision: state.revision + 1,
        entries,
        consent: consentOn
          ? state.consent
          : { enabled: true, sessionSnapshot: true, revision: state.consent.revision + 1 },
      };
      return this.ownerCommit(access, state, next, parsed.data);
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  ownerRemove(access: MemoryAccess, id: string, expectedRevision: string) {
    const operation = this.tail.then(async () => {
      if (access.actor !== "owner") throw new AgentMemoryError("DENIED");
      const state = await this.load(access, true);
      const previous = state.entries.find((row) => row.id === id);
      if (!previous) throw new AgentMemoryError("CONFLICT");
      if (previous.revision !== expectedRevision) throw new AgentMemoryError("CONFLICT");
      const next: UserProfileState = {
        ...state,
        revision: state.revision + 1,
        entries: state.entries.filter((row) => row.id !== id),
      };
      return this.ownerCommit(access, state, next, undefined);
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  private async ownerCommit<T>(
    access: MemoryAccess,
    state: UserProfileState,
    next: UserProfileState,
    result: T,
  ): Promise<T> {
    const guard = async () => {
      if (!(await access.authorize())) throw new AgentMemoryError("DENIED");
    };
    await guard();
    await this.persistence.save(access.ownerId, next, state.revision, guard);
    await guard();
    return result;
  }
  apply(access: MemoryAccess, proposal: MemoryProposal, authorizeWrite: () => Promise<void>) {
    const operation = this.tail.then(async () => {
      if (access.actor !== "owner" || memoryDigest(access.scope) !== memoryDigest(proposal.scope))
        throw new AgentMemoryError("DENIED");
      const state = await this.load(access);
      if (!state.consent.enabled || String(state.consent.revision) !== proposal.consentRevision)
        throw new AgentMemoryError("CONSENT_REQUIRED");
      const receipt = state.applications.find((row) => row.id === proposal.id);
      if (receipt) {
        if (receipt.digest !== proposal.digest) throw new AgentMemoryError("CONFLICT");
        await authorizeWrite();
        return undefined;
      }
      if (String(state.revision) !== proposal.memoryRevision)
        throw new AgentMemoryError("CONFLICT");
      const change = proposal.change;
      const previous = state.entries.find((row) => row.id === change.entry.id);
      if (
        change.action === "add"
          ? Boolean(previous)
          : !previous || previous.revision !== change.expectedEntryRevision
      )
        throw new AgentMemoryError("CONFLICT");
      const entries = state.entries.filter((row) => row.id !== change.entry.id);
      if (change.action !== "remove")
        entries.push(
          MemoryEntrySchema.parse({
            ...change.entry,
            revision: memoryDigest({ proposal: proposal.digest, revision: state.revision + 1 }),
          }),
        );
      if (entries.length > 40 || state.applications.length >= 128)
        throw new AgentMemoryError("LIMIT");
      const next = {
        ...state,
        revision: state.revision + 1,
        entries,
        applications: [...state.applications, { id: proposal.id, digest: proposal.digest }],
      };
      await authorizeWrite();
      await assertMemoryAccess(access);
      await this.persistence.save(access.ownerId, next, state.revision, async () => {
        await authorizeWrite();
        await assertMemoryAccess(access);
      });
      await assertMemoryAccess(access);
      return undefined;
    });
    this.tail = operation.catch(() => undefined);
    return operation;
  }
}
