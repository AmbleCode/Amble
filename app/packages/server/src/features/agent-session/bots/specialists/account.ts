import { BotsSpecialistsError, type BotsSpecialistsPersistence } from "./contracts.js";
import { BotsSpecialistsService } from "./service.js";
import type { SongSpecialistsRequest } from "@getpaseo/protocol/song-specialists";

export interface BotsAccountAccess {
  callerId: string;
  current(): boolean;
}

/** Account identity is derived from trusted host binding and live admission, never a request role. */
export class BotsAccountSpecialistsService {
  private active: { userId: string; service: BotsSpecialistsService } | null = null;
  constructor(
    private readonly ports: {
      ownerAccountId(): string | null;
      allowsCaller(callerId: string, userId: string): boolean;
      persistence(userId: string): BotsSpecialistsPersistence;
    },
  ) {}

  available(callerId: string): boolean {
    const userId = this.ports.ownerAccountId();
    return !!userId && this.ports.allowsCaller(callerId, userId);
  }

  async execute(access: BotsAccountAccess, userId: string, request: SongSpecialistsRequest) {
    const current = () =>
      access.current() &&
      this.ports.ownerAccountId() === userId &&
      this.ports.allowsCaller(access.callerId, userId);
    if (!current()) throw new BotsSpecialistsError("SONG_SPECIALISTS_DENIED");
    if (
      request.action === "publish" &&
      (request.minimumRole !== "owner" || request.projectId !== null)
    )
      throw new BotsSpecialistsError("SONG_SPECIALISTS_INVALID");
    if (this.active?.userId !== userId)
      this.active = { userId, service: new BotsSpecialistsService(this.ports.persistence(userId)) };
    const result = await this.active.service.execute(
      { role: "owner", current, allowsProject: async () => false },
      request,
    );
    if (!current()) throw new BotsSpecialistsError("SONG_SPECIALISTS_DENIED");
    return { userId, ...result };
  }
}
