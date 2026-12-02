import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { DotsData } from "./model";
import { resolveBotsChatPageLink } from "./page-chat-link";
import { styles } from "./styles";

type ChatPageLink = ReturnType<typeof resolveBotsChatPageLink>;

/** Link state for a page result shown inside a chat. Null when the result has no page. */
export function useBotsChatPageLink(
  snapshot: { ready: boolean; data: DotsData },
  serverId: string,
  agentId: string,
  page: { pageId: string; spaceId: string; deleted: boolean } | null,
): ChatPageLink | null {
  const hostOnline = useHostRuntimeIsConnected(serverId);
  if (!page || !snapshot.ready) return null;
  return resolveBotsChatPageLink(snapshot.data, { serverId, agentId }, page, { hostOnline });
}

/** Says why "Open saved page" is disabled, or that a later chat changed the page. */
export function BotsChatPageLinkNote({ link }: { link: ChatPageLink | null }) {
  const { t } = useTranslation();
  if (link?.kind === "disabled" && link.reason !== "page-deleted")
    return <Text style={styles.text}>{t(link.message)}</Text>;
  if (link?.kind === "ready" && link.editedByAnotherChat)
    return <Text style={styles.text}>{t("Another chat edited this page after this result.")}</Text>;
  return null;
}
