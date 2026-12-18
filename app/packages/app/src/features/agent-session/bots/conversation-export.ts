import type { BotPageReview } from "@getpaseo/protocol/bot-pages";
import { canUseBotsSpace, type DotChat, type DotsData, type Space } from "./model";
import { currentSavedBotsChat } from "./chat-search";
import { botsChatTargetKey } from "./chat-sync/controller";

export const BOT_EXPORT_FAILED =
  "Could not prepare a conversation export. Refresh proposed pages before retrying. DOTS_EXPORT_FAILED";
export interface BotsExportDestination {
  id: string;
  name: string;
  serverId: string;
  hostSpaceId: string;
  workspaceId: string | null;
  isDefault: boolean;
}
function destination(space: Space, defaultId: string | null): BotsExportDestination {
  return {
    id: space.id,
    name: space.name,
    serverId: space.hostBinding!.serverId,
    hostSpaceId: space.hostBinding!.spaceId ?? space.id,
    workspaceId: space.hostBinding!.workspaceId ?? null,
    isDefault: space.id === defaultId,
  };
}
function sameDestination(a: BotsExportDestination, b: BotsExportDestination) {
  return (
    a.id === b.id &&
    a.serverId === b.serverId &&
    a.hostSpaceId === b.hostSpaceId &&
    a.workspaceId === b.workspaceId
  );
}
export function botsExportDestinations(data: DotsData, chat: DotChat): BotsExportDestination[] {
  const dot = data.dots.find((row) => row.id === chat.dotId);
  if (
    !dot ||
    !chat.serverId ||
    !chat.workspaceId ||
    !chat.agentId ||
    !currentSavedBotsChat(data, chat)
  )
    return [];
  return data.spaces
    .filter(
      (space) => canUseBotsSpace(dot, space.id) && space.hostBinding?.serverId === chat.serverId,
    )
    .map((space) => destination(space, dot.spaceId))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

export interface BotsExportForm {
  chat: DotChat;
  open: boolean;
  selected: BotsExportDestination | null;
  phase: "idle" | "pending" | "ready" | "uncertain";
  review: BotPageReview | null;
  error: string | null;
  openingSpace: boolean;
  noticeHidden: boolean;
}
export interface BotsExportPorts {
  getData(): DotsData;
  isCurrent(chat: DotChat): boolean;
  online(serverId: string): boolean;
  supports(serverId: string): boolean;
  save(): Promise<void>;
  exportConversation(chat: DotChat, spaceId: string): Promise<BotPageReview>;
}

/** Screen-lifetime UI state; host export and review authority remain injected. */
export function createBotsConversationExport(ports: BotsExportPorts) {
  let forms: Readonly<Record<string, BotsExportForm>> = {};
  const listeners = new Set<() => void>();
  let closed = false;
  const publish = (key: string, form: BotsExportForm) => {
    if (closed) return;
    forms = { ...forms, [key]: form };
    for (const listener of listeners) listener();
  };
  const current = (chat: DotChat) =>
    Boolean(!closed && currentSavedBotsChat(ports.getData(), chat));
  const validDestination = (chat: DotChat, selected: BotsExportDestination | null) =>
    selected &&
    botsExportDestinations(ports.getData(), chat).some((item) => sameDestination(item, selected));
  const model = {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => forms,
    view(chat: DotChat, state: Readonly<Record<string, BotsExportForm>> = forms) {
      const form = state[botsChatTargetKey(chat)];
      const destinations = botsExportDestinations(ports.getData(), chat);
      const blockedReason = () => {
        if (!current(chat)) return "target-changed";
        if (!ports.online(chat.serverId ?? "")) return "offline";
        if (!ports.supports(chat.serverId ?? "")) return "unsupported";
        if (!destinations.length) return "no-spaces";
        if (form?.selected && !validDestination(chat, form.selected)) return "destination-changed";
        return null;
      };
      const reason = blockedReason();
      return {
        form,
        destinations,
        reason,
        canPrepare: Boolean(
          form &&
          form.phase === "idle" &&
          !form.openingSpace &&
          !reason &&
          form.selected &&
          ports.isCurrent(chat),
        ),
        canOpenSpace: Boolean(
          form?.selected &&
          (form.phase === "ready" || form.phase === "uncertain") &&
          validDestination(chat, form.selected) &&
          current(chat) &&
          !form.openingSpace,
        ),
      };
    },
    open(chat: DotChat) {
      if (
        !current(chat) ||
        !ports.isCurrent(chat) ||
        !chat.agentId ||
        !chat.workspaceId ||
        !chat.serverId
      )
        return;
      const key = botsChatTargetKey(chat);
      const previous = forms[key];
      publish(
        key,
        previous
          ? { ...previous, open: true, noticeHidden: false }
          : {
              chat: { ...chat },
              open: true,
              selected: botsExportDestinations(ports.getData(), chat)[0] ?? null,
              phase: "idle",
              review: null,
              error: null,
              openingSpace: false,
              noticeHidden: false,
            },
      );
    },
    closeForm(chat: DotChat) {
      const key = botsChatTargetKey(chat);
      if (forms[key]) publish(key, { ...forms[key], open: false });
    },
    select(chat: DotChat, id: string) {
      const key = botsChatTargetKey(chat);
      const form = forms[key];
      const selected = botsExportDestinations(ports.getData(), chat).find((item) => item.id === id);
      if (form?.phase === "idle" && selected) publish(key, { ...form, selected, error: null });
    },
    dismiss(chat: DotChat) {
      const key = botsChatTargetKey(chat);
      if (forms[key]?.phase === "pending" || forms[key]?.openingSpace) return;
      if (forms[key]?.phase === "uncertain") {
        publish(key, { ...forms[key], open: false, noticeHidden: true });
        return;
      }
      const next = { ...forms };
      delete next[key];
      forms = next;
      for (const listener of listeners) listener();
    },
    resetAfterReview(chat: DotChat) {
      const key = botsChatTargetKey(chat);
      const form = forms[key];
      if (
        form?.phase !== "uncertain" ||
        form.openingSpace ||
        !current(chat) ||
        !ports.isCurrent(chat)
      )
        return;
      // An explicit acknowledgement starts fresh setup; it never replays the request.
      publish(key, {
        ...form,
        phase: "idle",
        error: null,
        review: null,
        open: true,
        noticeHidden: false,
      });
    },
    async prepare(chat: DotChat, isActive: () => boolean = () => true) {
      const key = botsChatTargetKey(chat);
      const form = forms[key];
      if (!isActive() || !model.view(chat).canPrepare || !form?.selected) return;
      const selected = { ...form.selected };
      const pending: BotsExportForm = { ...form, phase: "pending", error: null };
      // Publish synchronously before awaiting: unmounting/reopening cannot duplicate dispatch.
      publish(key, pending);
      try {
        await ports.save();
        if (
          !isActive() ||
          !current(chat) ||
          !ports.isCurrent(chat) ||
          !validDestination(chat, selected) ||
          !ports.online(chat.serverId!) ||
          !ports.supports(chat.serverId!)
        )
          throw Error("DOTS_CONTEXT_TARGET_CHANGED");
        const review = await ports.exportConversation({ ...chat }, selected.id);
        if (
          !current(chat) ||
          !validDestination(chat, selected) ||
          review.source?.kind !== "conversation-export" ||
          review.source.agentId !== chat.agentId ||
          review.draft.spaceId !== selected.hostSpaceId ||
          review.decision !== "pending" ||
          review.deleted
        )
          throw Error("DOTS_HOST_RESPONSE_INVALID");
        // Record the originating target even when another conversation is now visible.
        publish(key, { ...forms[key], phase: "ready", review, selected, open: false });
      } catch {
        publish(key, {
          ...forms[key],
          phase: "uncertain",
          error: BOT_EXPORT_FAILED,
          selected,
          open: false,
        });
      }
    },
    async openSpace(
      chat: DotChat,
      selectSpace: (id: string) => void,
      isActive: () => boolean = () => true,
    ) {
      const key = botsChatTargetKey(chat);
      const form = forms[key];
      if (
        !isActive() ||
        !form?.selected ||
        !model.view(chat).canOpenSpace ||
        !ports.isCurrent(chat)
      )
        return;
      const selected = { ...form.selected };
      publish(key, { ...form, openingSpace: true });
      try {
        await ports.save();
        if (
          !isActive() ||
          !current(chat) ||
          !ports.isCurrent(chat) ||
          !validDestination(chat, selected)
        )
          return;
        model.closeForm(chat);
        selectSpace(selected.id);
      } catch {
        publish(key, {
          ...forms[key],
          error:
            "Couldn't save your Bots changes yet. Your drafts are kept. Try again in a moment.",
        });
      } finally {
        if (forms[key]) publish(key, { ...forms[key], openingSpace: false });
      }
    },
    dispose() {
      closed = true;
      listeners.clear();
    },
  };
  return model;
}
export type BotsConversationExportModel = ReturnType<typeof createBotsConversationExport>;
