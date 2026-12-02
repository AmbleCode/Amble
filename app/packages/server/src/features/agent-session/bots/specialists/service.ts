import { createHash } from "node:crypto";
import {
  SongSpecialistsRequestSchema,
  type SharedSongSpecialist,
  type SongSpecialistsRequest,
  type SongSpecialistsResult,
} from "@getpaseo/protocol/song-specialists";
import {
  BotsSpecialistsError,
  BotsSpecialistsStateSchema,
  type BotsSpecialistsAccess,
  type BotsSpecialistsPersistence,
  type BotsSpecialistsState,
} from "./contracts.js";

type Mutation = Extract<SongSpecialistsRequest, { action: "publish" | "unpublish" }>;

/** One host metadata writer. Sharing text never creates a runtime or grants tools. */
export class BotsSpecialistsService {
  private lane: Promise<unknown> = Promise.resolve();
  constructor(private readonly persistence: BotsSpecialistsPersistence) {}

  private assertCurrent(access: BotsSpecialistsAccess) {
    if (!access.current()) throw new BotsSpecialistsError("SONG_SPECIALISTS_DENIED");
  }
  private async load(): Promise<BotsSpecialistsState> {
    try {
      const state = BotsSpecialistsStateSchema.parse(
        (await this.persistence.load()) ?? { version: 1, records: [], receipts: [] },
      );
      if (
        new Set(state.records.map((row) => row.id)).size !== state.records.length ||
        new Set(state.receipts.map((row) => row.requestId)).size !== state.receipts.length
      )
        throw new Error();
      return state;
    } catch {
      throw new BotsSpecialistsError("SONG_SPECIALISTS_UNAVAILABLE");
    }
  }
  private async nextRecord(
    _access: BotsSpecialistsAccess,
    state: BotsSpecialistsState,
    request: Mutation,
  ) {
    const current = state.records.find((row) => row.id === request.id);
    if ((current?.revision ?? 0) !== request.expectedRevision)
      throw new BotsSpecialistsError("SONG_SPECIALISTS_CONFLICT");
    if (!current && state.records.length >= 256)
      throw new BotsSpecialistsError("SONG_SPECIALISTS_LIMIT");
    if (request.action === "unpublish") {
      if (!current) throw new BotsSpecialistsError("SONG_SPECIALISTS_CONFLICT");
      return { ...current, revision: current.revision + 1, shared: false };
    }
    // The Developer role is retired (ADR-0146): a specialist cannot be shared to Developers.
    if (request.minimumRole === "developer")
      throw new BotsSpecialistsError("SONG_SPECIALISTS_DENIED");
    return {
      id: request.id,
      name: request.name,
      instructions: request.instructions,
      minimumRole: request.minimumRole,
      projectId: request.projectId,
      revision: request.expectedRevision + 1,
      shared: true,
    };
  }
  private async mutate(
    access: BotsSpecialistsAccess,
    state: BotsSpecialistsState,
    request: Mutation,
  ): Promise<SharedSongSpecialist[]> {
    const digest = createHash("sha256").update(JSON.stringify(request)).digest("hex");
    const receipt = state.receipts.find((row) => row.requestId === request.requestId);
    if (receipt) {
      if (receipt.digest !== digest) throw new BotsSpecialistsError("SONG_SPECIALISTS_CONFLICT");
      return [receipt.record];
    }
    const next = await this.nextRecord(access, state, request);
    if (!Number.isSafeInteger(next.revision))
      throw new BotsSpecialistsError("SONG_SPECIALISTS_LIMIT");
    const updated = {
      ...state,
      records: [...state.records.filter((row) => row.id !== next.id), next],
      receipts: [...state.receipts, { requestId: request.requestId, digest, record: next }].slice(
        -256,
      ),
    };
    this.assertCurrent(access);
    try {
      await this.persistence.save(updated);
    } catch (error) {
      if (error instanceof BotsSpecialistsError) throw error;
      throw new BotsSpecialistsError("SONG_SPECIALISTS_UNAVAILABLE");
    }
    return [next];
  }
  private async visible(access: BotsSpecialistsAccess, records: SharedSongSpecialist[]) {
    const visible: SharedSongSpecialist[] = [];
    for (const row of records) {
      // COMPAT(developerRole): stored `minimumRole: "developer"` rows stay parseable but are
      // visible to the Owner only.
      if (access.role === "owner") visible.push(row);
    }
    this.assertCurrent(access);
    return { records: visible, canManage: access.role === "owner" };
  }
  async execute(
    access: BotsSpecialistsAccess,
    input: SongSpecialistsRequest,
  ): Promise<SongSpecialistsResult> {
    this.assertCurrent(access);
    const parsed = SongSpecialistsRequestSchema.safeParse(input);
    if (!parsed.success) throw new BotsSpecialistsError("SONG_SPECIALISTS_INVALID");
    const request = parsed.data;
    if (access.role !== "owner" && request.action !== "list" && request.action !== "read")
      throw new BotsSpecialistsError("SONG_SPECIALISTS_DENIED");
    const run = this.lane
      .catch(() => undefined)
      .then(async () => {
        this.assertCurrent(access);
        const state = await this.load();
        this.assertCurrent(access);
        let records = state.records;
        if (request.action === "publish" || request.action === "unpublish")
          records = await this.mutate(access, state, request);
        else if (request.action === "read")
          records = records.filter((row) => row.id === request.id);
        return this.visible(access, records);
      });
    this.lane = run;
    return run;
  }
}
