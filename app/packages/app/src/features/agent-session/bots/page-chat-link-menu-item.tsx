import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { Page, BotsProvenance } from "./model";
import {
  classifyBotsChatProbe,
  resolveBotsPageChatLink,
  type BotsChatProbe,
} from "./page-chat-link";

/**
 * "Open the chat that made this". Asks the page's computer whether the chat still exists, and says
 * why when it cannot be opened, so the action is never a dead button.
 */
function SourceChatItem({
  source,
  onOpen,
}: {
  source: BotsProvenance;
  onOpen(source: BotsProvenance): void;
}) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(source.serverId);
  const hostOnline = useHostRuntimeIsConnected(source.serverId);
  const [probe, setProbe] = useState<BotsChatProbe>("unknown");
  useEffect(() => {
    setProbe("unknown");
    if (!client || !hostOnline) return;
    let current = true;
    client
      .fetchAgent({ agentId: source.agentId, timeout: 10000 })
      .then((result) => current && setProbe(classifyBotsChatProbe(result)))
      .catch(() => current && setProbe("unreadable"));
    return () => {
      current = false;
    };
  }, [client, hostOnline, source.agentId]);
  const open = useCallback(() => onOpen(source), [onOpen, source]);
  const link = resolveBotsPageChatLink(
    { provenance: source },
    { hostOnline: !!client && hostOnline, probe },
  );
  if (link.kind === "hidden") return null;
  const ready = link.kind === "ready";
  let description: string | undefined;
  if (link.kind === "disabled") description = t(link.message);
  else if (link.kind === "checking") description = t("Checking that chat…");
  return (
    <DropdownMenuItem
      testID="song-page-source-chat"
      disabled={!ready}
      description={description}
      onSelect={open}
    >
      {t("Open the chat that made this")}
    </DropdownMenuItem>
  );
}

export function BotsPageChatLinkMenuItem({
  page,
  onOpen,
}: {
  page: Pick<Page, "provenance">;
  onOpen?: (source: BotsProvenance) => void;
}) {
  if (!page.provenance || !onOpen) return null;
  return <SourceChatItem source={page.provenance} onOpen={onOpen} />;
}
