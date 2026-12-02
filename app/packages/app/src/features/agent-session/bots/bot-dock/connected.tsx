import { BotPanelContainer, type BotPanelContainerProps } from "./connected-bot-panel";
import { useBotPanelSources } from "./use-bot-panel-sources";

/** The panel wired to the real session store, provider list, daemon client and Routing list. */
export function ConnectedBotPanel(
  props: Omit<BotPanelContainerProps, "sources"> & {
    serverId: string;
    agentId: string;
    /** False while the panel or the conversation is in the background: nothing is read then. */
    active: boolean;
  },
) {
  const sources = useBotPanelSources({
    serverId: props.serverId,
    agentId: props.agentId,
    active: props.active,
  });
  return <BotPanelContainer {...props} sources={sources} />;
}
