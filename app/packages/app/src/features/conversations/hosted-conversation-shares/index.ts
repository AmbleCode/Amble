import * as Clipboard from "expo-clipboard";
import { createConversationSharesTransport } from "@getpaseo/client/conversation-shares";
import {
  ConversationShareResultSchema,
  conversationShareFailure,
  type ConversationShareCommand,
} from "@getpaseo/protocol/conversation-shares";
import { getDesktopHost } from "@/desktop/host";
import {
  getAccountBridge,
  getAccountAccessToken,
  accountServiceConfiguration,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
  subscribeAccountSession,
} from "@/features/account-billing/account";
import { openExternalUrl } from "@/utils/open-external-url";
import type {
  SessionBundleClient,
  SessionLinkDependencies,
} from "@/features/conversations/session-bundles";

export function createSessionLinkDependencies(
  client: SessionBundleClient,
  workspaceId: string,
  sourceCurrent: () => boolean,
): SessionLinkDependencies | null {
  const openedGeneration = getAccountSessionGeneration();
  const accountCurrent = () => getAccountSessionGeneration() === openedGeneration;
  if (getDesktopHost() ? !getAccountBridge()?.conversationShares : !accountServiceConfiguration())
    return null;
  let sourceAgent: string | null = null;
  async function authorizeSource(agentId: string) {
    if (!accountCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!sourceCurrent()) throw new Error("SESSION_LINK_UNAVAILABLE");
    const result = await client.fetchAgentTimeline(agentId, {
      direction: "tail",
      limit: 1,
      projection: "canonical",
    });
    if (!accountCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (
      !sourceCurrent() ||
      result.error ||
      !result.agent ||
      result.agent.workspaceId !== workspaceId
    )
      throw new Error("SESSION_LINK_UNAVAILABLE");
    sourceAgent = agentId;
  }
  async function exchange(command: ConversationShareCommand) {
    if (!accountCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const bridge = getAccountBridge();
    const status = await bridge?.request({ action: "status" });
    if (!accountCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (status?.phase !== "connected" || !status.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const userId = status.userId;
    const generation = getAccountSessionGeneration();
    const controller = new AbortController();
    const current = () =>
      !controller.signal.aborted && accountCurrent() && isAccountSessionCurrent(userId, generation);
    const unsubscribe = subscribeAccountSession(() => {
      if (!current()) controller.abort();
    });
    try {
      let result: unknown;
      if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      if (getDesktopHost()) {
        if (!bridge?.conversationShares) throw new Error("SESSION_LINK_SETUP_REQUIRED");
        if (command.action === "create") {
          if (!sourceAgent) throw new Error("SESSION_LINK_UNAVAILABLE");
          await authorizeSource(sourceAgent);
          if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        }
        result = await bridge.conversationShares(command);
      } else {
        const config = accountServiceConfiguration();
        const token = await getAccountAccessToken();
        if (!token || !config || !current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        if (command.action === "create") {
          if (!sourceAgent) throw new Error("SESSION_LINK_UNAVAILABLE");
          await authorizeSource(sourceAgent);
          if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        }
        result = await createConversationSharesTransport({
          projectUrl: config.url,
          publishableKey: config.key,
        }).exchange(command, { accessToken: token, signal: controller.signal });
      }
      if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
      const parsed = ConversationShareResultSchema.safeParse(result);
      if (!parsed.success) throw new Error("SESSION_LINK_UNAVAILABLE");
      return parsed.data;
    } catch (error) {
      throw conversationShareFailure(error);
    } finally {
      unsubscribe();
      controller.abort();
    }
  }
  return {
    async create(input) {
      const result = await exchange({ action: "create", ...input });
      if (!("url" in result)) throw new Error("SESSION_LINK_UNAVAILABLE");
      return result;
    },
    async list() {
      const result = await exchange({ action: "list" });
      if (!("links" in result)) throw new Error("SESSION_LINK_UNAVAILABLE");
      return result.links;
    },
    async revoke(id) {
      const result = await exchange({ action: "revoke", id });
      if (!("revoked" in result)) throw new Error("SESSION_LINK_UNAVAILABLE");
    },
    authorizeSource,
    requestId: () => globalThis.crypto.randomUUID(),
    async copy(url) {
      if (!(await Clipboard.setStringAsync(url))) throw new Error("SESSION_LINK_UNAVAILABLE");
    },
    open: openExternalUrl,
  };
}
