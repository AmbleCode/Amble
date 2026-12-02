import type {
  SongSpecialistsRequest,
  SongSpecialistsResult,
  SharedSongSpecialist,
} from "@getpaseo/protocol/song-specialists";
import { emptyBotsPolicy, type Dot, type DotsData } from "../model";

export interface BotsSharingHost {
  serverId: string;
  label: string;
  available: boolean;
  supported?: boolean;
}
export interface BotsSharingPorts {
  request(serverId: string, request: SongSpecialistsRequest): Promise<SongSpecialistsResult>;
  projects(serverId: string): Promise<Array<{ id: string; name: string }>>;
  add(record: SharedSongSpecialist): Promise<void>;
  createId(): string;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive: boolean;
  }): Promise<boolean>;
}

export function sharingMutation(input: {
  dot: Pick<Dot, "id" | "name" | "instructions">;
  record: SharedSongSpecialist | null;
  stop: boolean;
  audience: "owner" | "developer";
  projectId: string;
  requestId: string;
}): SongSpecialistsRequest {
  const common = {
    id: input.dot.id,
    requestId: input.requestId,
    expectedRevision: input.record?.revision ?? 0,
  };
  if (input.stop) return { ...common, action: "unpublish" };
  return {
    ...common,
    action: "publish",
    name: input.dot.name,
    instructions: input.dot.instructions,
    minimumRole: input.audience,
    projectId: input.audience === "developer" ? input.projectId : null,
  };
}

export function sharingReview(
  stop: boolean,
  audience: "owner" | "developer",
  computer: string,
  project: string,
) {
  if (stop)
    return {
      title: "Stop sharing this specialist?",
      confirmLabel: "Stop sharing",
      message: "New retrievals stop. Private device copies and existing conversations remain.",
      values: {},
    };
  const scope =
    audience === "owner"
      ? "Share the current name and instructions on {{computer}} with connected Full Access devices."
      : "Share the current name and instructions on {{computer}} with Full Access and project Developers.";
  return {
    title: "Share this specialist?",
    confirmLabel: "Share specialist",
    message: `${scope} Chats, credentials, Spaces, schedules, models and tool grants stay separate.`,
    values: { computer, project },
  };
}

export function sharingStatus(busy: boolean, shared: boolean, canManage: boolean) {
  if (busy) return "Checking sharing…";
  if (shared) return "Shared on this computer";
  if (canManage) return "Not shared on this computer";
  return "Only people with Full Access can manage sharing.";
}
/** Explicit private snapshot: no tool, model, Space, chat or connected-app authority transfers. */
export function addSharedBotsCopy(
  data: DotsData,
  source: SharedSongSpecialist,
  id: string,
): DotsData {
  if (!source.shared || data.dots.length >= 64 || data.dots.some((row) => row.id === id))
    throw new Error("SONG_SPECIALISTS_LIMIT");
  return {
    ...data,
    tab: "dots",
    selectedDotId: id,
    selectedPageId: null,
    dots: [
      ...data.dots,
      {
        id,
        name: source.name,
        instructions: source.instructions,
        spaceId: null,
        authorizedSpaceIds: [],
        policy: emptyBotsPolicy(),
      },
    ],
  };
}

export function botsSharingError(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "SONG_SPECIALISTS_CONFLICT")
    return "Sharing changed on the computer. Refresh before trying again. SONG_SPECIALISTS_CONFLICT";
  if (code === "SONG_SPECIALISTS_DENIED")
    return "This specialist is no longer shared with your access level. SONG_SPECIALISTS_DENIED";
  if (code === "SONG_SPECIALISTS_LIMIT")
    return "The specialist limit has been reached. Existing work is preserved. SONG_SPECIALISTS_LIMIT";
  return "Could not confirm sharing. Refresh to check the computer before trying again. SONG_SPECIALISTS_UNAVAILABLE";
}
