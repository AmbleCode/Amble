// Starting a page's chat in the new Bots layout. It prepares a draft for a page chat: the page staged in the Bot's instructions, the Bot's reviewed request, its
// model or profile intent, and a chat row that remembers the page. Nothing is sent; the chat opens
// in its Bot's place with the task in the message box, and the person sends it there.
import { saveAgentModelDraftIntent } from "@/agent-profiles/draft-intent";
import { fetchProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import {
  buildSelectableProviderSelectorProviders,
  getAllProviderModelRows,
} from "@/provider-selection/provider-selection";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { generateDraftId } from "@/stores/draft-keys";
import { dotsRepository as repository } from "../device-store";
import { prepareDotChat } from "../handoff";
import { stageIntoUnsentMessage } from "../connections/host-ports";
import {
  buildDotPrompt,
  effectiveBotsPolicy,
  type BotsModelBinding,
  type Dot,
  type DotChat,
  type Page,
} from "../model";
import { waitForBotsModelCatalog } from "../model-readiness";
import { keepsBotModelSetting } from "../model-selection";
import { frameDraftSteps } from "./chat";

/** As many chats as one device keeps links for. */
export const PAGE_CHAT_LIMIT = 512;

export type PageChatFailure =
  | "limit"
  | "source"
  | "model-unavailable"
  | "profile-unavailable"
  | "host-link"
  | "failed";

/** Which words the person needs for a preparation that threw. */
export function pageChatFailure(error: unknown): PageChatFailure {
  const code = error instanceof Error ? error.message : "";
  if (code === "BOT_CREATION_HOST_LINK_REQUIRED") return "host-link";
  if (code === "DOTS_SOURCE_INVALID") return "source";
  if (code === "DOTS_MODEL_UNAVAILABLE" || code === "DOTS_MODEL_LOADING")
    return "model-unavailable";
  if (code === "DOTS_PROFILE_UNAVAILABLE") return "profile-unavailable";
  return "failed";
}

/**
 * A page chat opens ready to send, so its saved model is checked now: wait for a cold model list,
 * then refuse a model that computer no longer offers.
 */
async function prepareModel(draftId: string, binding: BotsModelBinding): Promise<void> {
  const runtime = getHostRuntimeStore();
  const client = runtime.getClient(binding.serverId);
  const connected = () =>
    runtime.getClient(binding.serverId) === client &&
    isHostRuntimeConnected(runtime.getSnapshot(binding.serverId));
  if (!client || !connected()) throw new Error("DOTS_MODEL_UNAVAILABLE");
  const catalog = await waitForBotsModelCatalog({
    provider: binding.provider,
    current: connected,
    read: () => fetchProvidersSnapshot({ client, serverId: binding.serverId, cwd: null }),
  });
  const rows = getAllProviderModelRows(
    buildSelectableProviderSelectorProviders(catalog.entries, {
      selectedProvider: binding.provider,
    }),
  );
  if (!rows.some((row) => row.provider === binding.provider && row.modelId === binding.model))
    throw new Error("DOTS_MODEL_UNAVAILABLE");
  await saveAgentModelDraftIntent({ draftId, ...binding });
}

/**
 * Makes the page chat's draft and its chat row, then returns the row so the layout can open it.
 * Returns "limit" without writing anything when the device already holds as many chats as it can.
 */
export async function preparePageChat(
  dot: Dot,
  task: string,
  page: Page | null,
): Promise<DotChat | "limit"> {
  if (repository.getSnapshot().data.chats.length >= PAGE_CHAT_LIMIT) return "limit";
  const selected = repository.getSnapshot().data;
  let created: DotChat | null = null;
  await prepareDotChat(
    { dot, task, page, source: selected.taskSources?.[dot.id] },
    {
      createId: generateDraftId,
      saveBot: () => repository.flush(),
      ...frameDraftSteps(dot),
      prepareModel: async (draftId, binding) => {
        if (keepsBotModelSetting(repository.getSnapshot().data, dot))
          await prepareModel(draftId, binding);
      },
      recordDraft: async (draftId) => {
        const chat: DotChat = {
          draftId,
          dotId: dot.id,
          pageId: page?.id ?? null,
          title: task.trim().slice(0, 160),
          createdAt: Date.now(),
          serverId: null,
          workspaceId: null,
          agentId: null,
          ...(page ? { pageRevision: page.revision } : {}),
          policy: effectiveBotsPolicy(repository.getSnapshot().data, dot),
        };
        if (!repository.change((current) => ({ ...current, chats: [...current.chats, chat] })))
          throw new Error("DOTS_SAVE_REQUIRED");
        await repository.flush();
        if (repository.getSnapshot().status !== "saved") throw new Error("DOTS_SAVE_REQUIRED");
        created = chat;
      },
      openDraft: () => undefined,
    },
  );
  if (!created) throw new Error("DOTS_CHAT_FAILED");
  return created;
}

/**
 * Continues a page's existing chat with the page as it is now: adds that page snapshot to the
 * chat's unsent message (never twice, never sent), for the layout to then show the chat.
 * A chat with no conversation yet ("draft") has its page in the draft's instructions already, so
 * nothing more is staged and the layout just shows it.
 */
export async function continuePageChat(
  chat: DotChat,
  dot: Dot,
  page: Page,
  task: string,
  isCurrent: () => boolean,
): Promise<"staged" | "draft"> {
  if (chat.dotId !== dot.id || chat.pageId !== page.id) throw new Error("DOTS_PAGE_SCOPE_DENIED");
  if (!chat.serverId || !chat.agentId || !chat.workspaceId) return "draft";
  const text = buildDotPrompt(
    dot,
    task.trim() || "Continue working with this current page snapshot.",
    page,
  );
  await stageIntoUnsentMessage(isCurrent)(
    {
      serverId: chat.serverId,
      workspaceId: chat.workspaceId,
      agentId: chat.agentId,
      dotId: dot.id,
    },
    text,
  );
  return "staged";
}
