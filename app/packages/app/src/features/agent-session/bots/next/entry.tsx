// The Bots screen, as the Bots route shows it. It binds the one host
// shared screens work with (and binds again whenever that host or its connection changes), keeps
// their reads fresh while the layout is on screen, and gives them Amble's theme and the Bots' look.
import type { QueryKey } from "@tanstack/react-query";
import { router as appRouter, useLocalSearchParams } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useBotsStrings } from "../kit/strings";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { queryClient } from "@/data/query-client";
import { useAppVisible } from "@/hooks/use-app-visible";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useHostFeatureMap } from "@/runtime/host-features";
import {
  useHostRuntimeClient,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { resolveBotsSurfaceServerId } from "../computer";
import { dotsRepository as repository } from "../device-store";
import { BotsStyleScope } from "../style-scope";
import { readSharedLocation, sharedNavigation } from "../kit/compat/expo-router";
import { NextBotsHostSync, nextBotsHostNotice } from "./host-sync-mount";
import { LookPreferenceProvider, PetLibraryHosts, useHostLookPreference } from "../pets";
import { NotificationAvatarCopies } from "../notification-avatar-copies";
import { useBotComputerAutoBind } from "../computer/use-auto-bind";
import { BotsSaveRecovery, useBotsSaveRecovery } from "../save-recovery";
import { HostBotLookProvider, useBotLookStore } from "../pets/look-store";
import { reportSessionChanged } from "../seams/auth";
import { bindSeamHost } from "../seams/host";
import { KINDS, liveOptions, readKindsAgain, type Kind } from "../seams/live";
import { confirmRoutineRun, frameBotRemoval } from "./bot-removal";
import { readLinkedAgentAddress, readLinkedAsk } from "../model";
import { BotsFrame } from "./frame";
import { BotsSafeArea } from "./safe-area";
import { createNamedBot } from "./new-bot";
import { startGroup } from "./new-group";
import {
  chooseFrameHost,
  deviceBotOrder,
  deviceRooms,
  seamAgentsOf,
  seamQuestionsOf,
  seamRequestsOf,
} from "./host-binding";
import { keepDeviceWords } from "./device-words";
import { seedPreviewChatDrafts, seedPreviewSample } from "../preview-sample";
import { buildNewWorkspaceDraftKey } from "@/stores/draft-keys";
import { flushDraftPersistStorage, useDraftStore } from "@/stores/draft-store";

const ALL_KINDS = Object.keys(KINDS) as Kind[];

/** Binds `serverId` for the shared screens while this layout is mounted. */
function useFrameHost(serverId: string | null) {
  const { t } = useBotsStrings();
  const toast = useOptionalToast();
  const client = useHostRuntimeClient(serverId ?? "");
  useEffect(() => {
    if (!serverId || !client) {
      bindSeamHost(null);
      reportSessionChanged();
      return;
    }
    const session = () => useSessionStore.getState().sessions[serverId];
    bindSeamHost({
      serverId,
      client,
      agents: () => seamAgentsOf(session()?.agents ?? new Map()),
      questions: () =>
        seamQuestionsOf(session()?.pendingPermissions ?? new Map(), session()?.agents ?? new Map()),
      requests: () =>
        seamRequestsOf(session()?.pendingPermissions ?? new Map(), session()?.agents ?? new Map()),
      botOrder: () => deviceBotOrder(repository.getSnapshot().data),
      rooms: () => deviceRooms(repository.getSnapshot().data),
      removeBot: frameBotRemoval(t, (message) => toast?.error(message)),
      confirmRoutineRun: confirmRoutineRun(t),
      nameNewBot: createNamedBot,
      startGroup,
    });
    reportSessionChanged();
    // What was read belongs to the host bound before: read it again from this one.
    readKindsAgain(queryClient, ALL_KINDS);
    return () => {
      bindSeamHost(null);
      reportSessionChanged();
    };
  }, [client, serverId, t, toast]);
}

/** Visible shared screens re-read every 10 seconds, as the approval card does; hidden ones do not. */
function useFreshReads(visible: boolean) {
  useEffect(() => {
    for (const kind of ALL_KINDS)
      queryClient.setQueryDefaults(KINDS[kind] as QueryKey, liveOptions(visible));
    return () => {
      for (const kind of ALL_KINDS)
        queryClient.setQueryDefaults(KINDS[kind] as QueryKey, liveOptions(false));
    };
  }, [visible]);
}

export function NextBotsScreen() {
  const toast = useOptionalToast();
  const snapshot = useSyncExternalStore(
    repository.subscribe,
    repository.getSnapshot,
    repository.getSnapshot,
  );
  useEffect(() => {
    void repository.load().then(async () => {
      // Test previews only (see preview-sample.ts).
      seedPreviewSample(repository);
      const written = seedPreviewChatDrafts(
        repository.getSnapshot().data,
        (draftId) =>
          Boolean(useDraftStore.getState().getDraftInput(buildNewWorkspaceDraftKey(draftId))),
        (draft) =>
          useDraftStore.getState().saveDraftInput({
            draftKey: buildNewWorkspaceDraftKey(draft.draftId),
            draft: { text: draft.text, attachments: [] },
          }),
      );
      if (written) await flushDraftPersistStorage();
      return undefined;
    });
  }, []);
  // Before the screens below draw it.
  useMemo(() => keepDeviceWords(snapshot.data), [snapshot.data]);
  const routeFocused = useIsFocused();
  const appVisible = useAppVisible();
  const visible = routeFocused && appVisible;
  const hosts = useHosts();
  const hostIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const connections = useHostRuntimeConnectionStatuses(hostIds);
  const botsDocument = useHostFeatureMap(hostIds, "botSync");
  const serverId = useMemo(
    () =>
      chooseFrameHost(
        snapshot.data,
        hostIds.map((id) => ({
          serverId: id,
          online: connections.get(id) === "online",
          botsDocument: botsDocument.get(id) === true,
        })),
      ),
    [botsDocument, connections, hostIds, snapshot.data],
  );
  const createHosts = useMemo(
    () =>
      hosts.map((host) => ({
        serverId: host.serverId,
        label: hostDisplayName(host),
        available: connections.get(host.serverId) === "online",
      })),
    [connections, hosts],
  );
  useFrameHost(serverId);
  useFreshReads(visible);
  // After a reload the host's agents come from the device's copy until the host's own list
  // arrives; until then the layout says it is loading rather than what that copy says.
  const loading = useSessionStore((state) =>
    serverId ? state.sessions[serverId]?.hasHydratedAgents !== true : false,
  );
  // The look Bots are drawn with: the computer the shown Bot names, else the last
  // computer shown, else the first saved one. This grants no access.
  const namedLookHost = useMemo(() => resolveBotsSurfaceServerId(snapshot.data), [snapshot.data]);
  const rememberedLookHost = useBotLookStore((state) => state.lastHost);
  const lookHost =
    namedLookHost ??
    (rememberedLookHost && hostIds.includes(rememberedLookHost)
      ? rememberedLookHost
      : (hostIds[0] ?? null));
  const lookPreference = useHostLookPreference(lookHost);
  useBotComputerAutoBind(snapshot);
  const say = useCallback((message: string) => toast?.show(message), [toast]);
  const recovery = useBotsSaveRecovery(snapshot, say);

  // `/dots?specialist=` opens that Bot; `/dots?view=` opens a shared screen in its place.
  const params = useLocalSearchParams<Record<string, string>>();
  // Older links chose a layout with `?ui=`. There is one layout now: drop the parameter.
  const { ui } = params;
  useEffect(() => {
    if (ui !== undefined) appRouter.setParams({ ui: undefined });
  }, [ui]);
  const linkKey = JSON.stringify(
    Object.entries(params).filter(
      (entry): entry is [string, string] => entry[0] !== "ui" && typeof entry[1] === "string",
    ),
  );
  const link = useMemo(() => {
    const search = new URLSearchParams(JSON.parse(linkKey) as [string, string][]);
    return readSharedLocation(`/dots?${search}`);
  }, [linkKey]);
  useEffect(() => {
    if (link?.kind === "shared") sharedNavigation.reset(link.location);
    else sharedNavigation.reset();
  }, [link]);
  const linkedBot = link?.kind === "bots" && "dotId" in link.location ? link.location.dotId : null;
  const linkedChat = useMemo(
    () =>
      typeof params.conversation === "string"
        ? { draftId: params.conversation, panel: params.panel }
        : null,
    [params.conversation, params.panel],
  );
  // `&ask=` puts words in that Bot's box, unsent. The parameter is dropped once taken, so
  // returning to the address does not fill the box again.
  const [linkedAsk, setLinkedAsk] = useState<{ dotId: string; text: string } | null>(null);
  const { ask } = params;
  const askedBotExists = snapshot.ready && snapshot.data.dots.some((dot) => dot.id === linkedBot);
  useEffect(() => {
    if (ask === undefined || !linkedBot || !askedBotExists) return;
    const text = readLinkedAsk(ask);
    if (text) setLinkedAsk({ dotId: linkedBot, text });
    appRouter.setParams({ ask: undefined });
  }, [ask, askedBotExists, linkedBot]);
  const takeLinkedAsk = useCallback(() => setLinkedAsk(null), []);
  // `?agentAddress=` opens New Bot to connect that agent, once; the form asks before connecting.
  const [linkedAgent, setLinkedAgent] = useState<string | null>(null);
  const { agentAddress } = params;
  useEffect(() => {
    if (agentAddress === undefined || !snapshot.ready) return;
    const address = readLinkedAgentAddress(agentAddress);
    if (address) setLinkedAgent(address);
    appRouter.setParams({ agentAddress: undefined });
  }, [agentAddress, snapshot.ready]);
  const takeLinkedAgent = useCallback(() => setLinkedAgent(null), []);
  const linkedPage = link?.kind === "bots" && "spaceId" in link.location ? link.location : null;

  const showBotsSettings = useCallback(() => appRouter.push("/settings/bots"), []);
  return (
    <BotsStyleScope access="allowed" visible={visible} serverId={lookHost}>
      <HostBotLookProvider host={lookHost} active={visible}>
        <LookPreferenceProvider preference={lookPreference}>
          <PetLibraryHosts />
          <NotificationAvatarCopies dots={snapshot.data.dots} ready={snapshot.ready} />
          <NextBotsHostSync />
          <BotsSafeArea>
            <BotsSaveRecovery
              snapshot={snapshot}
              retry={recovery.retry}
              copyBackup={recovery.copyBackup}
              reloadSaved={recovery.reloadSaved}
            />
            <BotsFrame
              data={snapshot.data}
              hostNotice={nextBotsHostNotice}
              hostId={serverId}
              loading={loading}
              focused={routeFocused}
              hosts={createHosts}
              linkedBotId={linkedBot}
              linkedAsk={linkedAsk}
              onLinkedAskTaken={takeLinkedAsk}
              linkedAgent={linkedAgent}
              onLinkedAgentTaken={takeLinkedAgent}
              linkedPage={linkedPage}
              linkedChat={linkedChat}
              showBotsSettings={showBotsSettings}
            />
          </BotsSafeArea>
        </LookPreferenceProvider>
      </HostBotLookProvider>
    </BotsStyleScope>
  );
}
