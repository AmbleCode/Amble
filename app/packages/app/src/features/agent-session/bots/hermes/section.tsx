import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useTranslation } from "react-i18next";
import { BotCheckpointsPanel, type CheckpointBotChoice } from "./checkpoints-panel";
import { BotCuratorPanel } from "./curator-panel";
import { BotImportPanel } from "./import-panel";
import { HermesPanel } from "./panel-shell";

/**
 * Owner-only ADR-0319 settings. Each panel renders only when the host advertises its own
 * capability, so an older host shows nothing instead of a dead control.
 */
export function BotsHermesSection({
  serverId,
  bots,
}: {
  serverId: string;
  bots: CheckpointBotChoice[];
}) {
  const { t } = useTranslation();
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const checkpoints = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.songBotCheckpoints === true,
  );
  const dailyCopies = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.botDailyCopies === true,
  );
  const curator = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.songBotCurator === true,
  );
  const importPreview = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.songBotImport === true,
  );
  const client = useHostRuntimeClient(serverId);
  if (!isOwner || !client) return null;
  return (
    <>
      {checkpoints ? (
        <HermesPanel
          titleKey="botCheckpoints.title"
          hintKey="botCheckpoints.hint"
          testID="bots-hermes-checkpoints"
        >
          <BotCheckpointsPanel client={client} bots={bots} dailyCopies={dailyCopies} />
        </HermesPanel>
      ) : null}
      {curator ? (
        <HermesPanel
          titleKey="botCurator.title"
          hintKey="botCurator.hint"
          testID="bots-hermes-curator"
        >
          <BotCuratorPanel client={client} />
        </HermesPanel>
      ) : null}
      {importPreview ? (
        <HermesPanel
          titleKey="botImport.title"
          hintKey="botImport.hint"
          testID="bots-hermes-import"
        >
          <BotImportPanel client={client} />
        </HermesPanel>
      ) : null}
    </>
  );
}
