import type { Dot, DotChat } from "../model";
import { BotCorrectionsSection } from "./corrections";
import { useBotCorrectionsPort } from "./corrections-host";

export function HostBotCorrections({
  dot,
  chats,
  active,
}: {
  dot: Dot;
  chats: readonly DotChat[];
  active: boolean;
}) {
  const port = useBotCorrectionsPort(dot, chats);
  return <BotCorrectionsSection dotId={dot.id} port={port} active={active} />;
}
