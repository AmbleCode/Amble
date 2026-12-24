import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { BotCheckpointsPanel, type CheckpointBotChoice } from "./checkpoints-panel";
import { BotCuratorPanel } from "./curator-panel";
import { BotImportPanel } from "./import-panel";
import { BotProactivityPanel } from "./proactivity-panel";
import { HermesPanel } from "./panel-shell";

type HermesFeature =
  | "botCheckpoints"
  | "botDailyCopies"
  | "botCurator"
  | "botImport"
  | "botProactivity";

/** Whether the host advertises `feature`. */
function useHermesFeature(serverId: string, feature: HermesFeature): boolean {
  return useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.[feature] === true,
  );
}

/** Whether the session holds `daemon.manage`: these panels are the Owner's. */
function useHermesOwner(serverId: string): boolean {
  return useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
}

/**
 * Checkpoints. Owner-only, and only on a host that advertises them, so an older host shows
 * nothing instead of a dead control.
 */
export function BotsCheckpointsSection({
  serverId,
  bots,
}: {
  serverId: string;
  bots: CheckpointBotChoice[];
}) {
  const isOwner = useHermesOwner(serverId);
  const checkpoints = useHermesFeature(serverId, "botCheckpoints");
  const dailyCopies = useHermesFeature(serverId, "botDailyCopies");
  const client = useHostRuntimeClient(serverId);
  if (!isOwner || !client || !checkpoints) return null;
  return (
    <HermesPanel
      titleKey="botCheckpoints.title"
      hintKey="botCheckpoints.hint"
      testID="bots-hermes-checkpoints"
    >
      <BotCheckpointsPanel client={client} bots={bots} dailyCopies={dailyCopies} />
    </HermesPanel>
  );
}

/** Skill upkeep (the curator). Owner-only, and only on a host that advertises it. */
export function BotsCuratorSection({ serverId }: { serverId: string }) {
  const isOwner = useHermesOwner(serverId);
  const curator = useHermesFeature(serverId, "botCurator");
  const client = useHostRuntimeClient(serverId);
  if (!isOwner || !client || !curator) return null;
  return (
    <HermesPanel titleKey="botCurator.title" hintKey="botCurator.hint" testID="bots-hermes-curator">
      <BotCuratorPanel client={client} />
    </HermesPanel>
  );
}

/** Import preview. Owner-only, and only on a host that advertises it. */
export function BotsImportSection({ serverId }: { serverId: string }) {
  const isOwner = useHermesOwner(serverId);
  const importPreview = useHermesFeature(serverId, "botImport");
  const client = useHostRuntimeClient(serverId);
  if (!isOwner || !client || !importPreview) return null;
  return (
    <HermesPanel titleKey="botImport.title" hintKey="botImport.hint" testID="bots-hermes-import">
      <BotImportPanel client={client} />
    </HermesPanel>
  );
}

/** Proactive work. Owner-only, and only on a host that advertises it. */
export function BotsProactivitySection({ serverId }: { serverId: string }) {
  const isOwner = useHermesOwner(serverId);
  const proactivity = useHermesFeature(serverId, "botProactivity");
  const client = useHostRuntimeClient(serverId);
  if (!isOwner || !client || !proactivity) return null;
  return (
    <HermesPanel
      titleKey="Proactive Bots"
      hintKey="Choose what Bots may bring you on their own, and when they look in the background."
      testID="bots-hermes-proactivity"
    >
      <BotProactivityPanel client={client} />
    </HermesPanel>
  );
}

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
  return (
    <>
      <BotsCheckpointsSection serverId={serverId} bots={bots} />
      <BotsCuratorSection serverId={serverId} />
      <BotsImportSection serverId={serverId} />
      <BotsProactivitySection serverId={serverId} />
    </>
  );
}
