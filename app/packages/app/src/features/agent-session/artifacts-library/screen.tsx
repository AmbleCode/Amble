import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import AsyncStorage from "@/storage/legacy-key-storage";
import { useIsFocused } from "expo-router/react-navigation";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { MenuHeader } from "@/components/headers/menu-header";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeConnectionStatuses,
  useHosts,
  useHostRegistryLoaded,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import { clearAgentAttentionOnSelect } from "@/workspace/clear-agent-attention";
import { createArtifactsPorts } from "@/features/agent-session/artifacts";
import { ArtifactsLibrary } from "./library";
import {
  createArtifactCatalog,
  createArtifactCatalogCache,
  type ArtifactHost,
  type CatalogSnapshot,
} from "./catalog";
import { isPublishedArtifact, type LibraryArtifact, type LibraryItem } from "./model";
import { LibraryArtifactPreview } from "./preview";
import { createPublishedCatalog, type PublishedHost } from "./published";
import { KeptSection } from "./kept-section";
import { PublishedArtifactPreview } from "./published-preview";
import { useArtifactPreferences } from "./preferences";
import {
  createArtifactCatalogPersistence,
  type ArtifactCatalogPersistence,
} from "./persistent-cache";

// Metadata belongs to this app's host registry session, independently of route mounts.
const sessionCaches = new WeakMap<
  ReturnType<typeof getHostRuntimeStore>,
  { cache: ReturnType<typeof createArtifactCatalogCache>; persistence: ArtifactCatalogPersistence }
>();

export function ArtifactsScreen() {
  const focused = useIsFocused();
  const registryLoaded = useHostRegistryLoaded();
  return focused && registryLoaded ? (
    <ConnectedArtifactsScreen />
  ) : (
    <View style={styles.container} />
  );
}

function ConnectedArtifactsScreen() {
  "use no memo";
  // Connection status/generation changes must refresh the injected clients even
  // when the registry object stays stable. Preserve those explicit dependencies.
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const statuses = useHostRuntimeConnectionStatuses(serverIds);
  const generations = useSessionStore((state) =>
    serverIds.map((id) => state.sessions[id]?.clientGeneration ?? -1).join(","),
  );
  const runtime = getHostRuntimeStore();
  const targets = useMemo(() => {
    void generations;
    void statuses;
    return hosts.map(
      (host): ArtifactHost => ({
        serverId: host.serverId,
        serverName: hostDisplayName(host),
        client: runtime.getClient(host.serverId),
        connected: isHostRuntimeConnected(runtime.getSnapshot(host.serverId)),
        denied: Boolean(runtime.getSnapshot(host.serverId)?.authFailureReason),
      }),
    );
  }, [hosts, statuses, generations, runtime]);
  // Server features arrive after the connection, so they are selected in their own right.
  const publishedSupport = useSessionStore((state) =>
    serverIds
      .map((id) => (state.sessions[id]?.serverInfo?.features?.artifacts === true ? "1" : "0"))
      .join(""),
  );
  const publishedHosts = useMemo(() => {
    const connections = generations.split(",");
    return targets.map(
      (target, index): PublishedHost => ({
        serverId: target.serverId,
        serverName: target.serverName,
        // Same reading as the saved-reference catalog: a resident client is connected unless told otherwise.
        connected: Boolean(target.client) && (target.connected ?? true),
        denied: Boolean(target.denied),
        supported: publishedSupport[index] === "1",
        connection: Number(connections[index]),
        ports: createArtifactsPorts(target.serverId),
      }),
    );
  }, [targets, publishedSupport, generations]);
  let session = sessionCaches.get(runtime);
  if (!session) {
    session = {
      cache: createArtifactCatalogCache(),
      persistence: createArtifactCatalogPersistence(AsyncStorage),
    };
    sessionCaches.set(runtime, session);
  }
  return (
    <CatalogScreen
      hosts={targets}
      cache={session.cache}
      persistence={session.persistence}
      publishedHosts={publishedHosts}
    />
  );
}

function CatalogScreen({
  hosts,
  cache,
  persistence,
  publishedHosts,
}: {
  hosts: ArtifactHost[];
  cache: ReturnType<typeof createArtifactCatalogCache>;
  persistence: ArtifactCatalogPersistence;
  publishedHosts: PublishedHost[];
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const timeFrame = useArtifactPreferences((state) => state.filters.timeFrame);
  const [catalog] = useState(() => createArtifactCatalog(hosts, cache, { timeFrame, persistence }));
  const snapshot = useSyncExternalStore(
    catalog.subscribe,
    catalog.getSnapshot,
    catalog.getSnapshot,
  );
  const [publishedCatalog] = useState(createPublishedCatalog);
  const published = useSyncExternalStore(
    publishedCatalog.subscribe,
    publishedCatalog.getSnapshot,
    publishedCatalog.getSnapshot,
  );
  const [selected, setSelected] = useState<LibraryItem | null>(null);
  useEffect(() => {
    catalog.updateHosts(hosts);
    catalog.setTimeFrame(timeFrame);
    void catalog.load();
    setSelected(null);
  }, [catalog, hosts, timeFrame]);
  useEffect(() => () => catalog.dispose(), [catalog]);
  useEffect(() => {
    publishedCatalog.updateHosts(publishedHosts);
  }, [publishedCatalog, publishedHosts]);
  useEffect(() => () => publishedCatalog.dispose(), [publishedCatalog]);
  const keptSection = useMemo(() => <KeptSection hosts={publishedHosts} />, [publishedHosts]);
  const openConversation = useCallback(
    (entry: LibraryArtifact) => {
      clearAgentAttentionOnSelect(entry.serverId, entry.agentId);
      router.push(buildHostAgentDetailRoute(entry.serverId, entry.agentId) as Href);
    },
    [router],
  );
  const refresh = useCallback(() => {
    setSelected(null);
    void catalog.refresh();
    void publishedCatalog.refresh();
  }, [catalog, publishedCatalog]);
  const retryPublished = useCallback(
    (serverId: string) => void publishedCatalog.refresh(serverId),
    [publishedCatalog],
  );
  const findMore = useCallback(() => void catalog.findMore(), [catalog]);
  const connect = useCallback(() => router.push("/open-project" as Href), [router]);
  const close = useCallback(() => setSelected(null), []);
  return (
    <View style={styles.container}>
      <MenuHeader title={t("artifactsLibrary.title")} />
      <ArtifactsLibrary
        keptFiles={keptSection}
        snapshot={snapshot}
        onRefresh={refresh}
        onFindMore={findMore}
        onOpen={setSelected}
        onConversation={openConversation}
        onConnect={connect}
        published={published}
        onRetryPublished={retryPublished}
      />
      {selected ? (
        <SelectedPreview
          key={selected.key}
          entry={selected}
          hosts={hosts}
          publishedHosts={publishedHosts}
          snapshot={snapshot}
          onChanged={retryPublished}
          onClose={close}
        />
      ) : null}
    </View>
  );
}

/** Each kind of row keeps its own viewer, and closes when its computer's access ends. */
function SelectedPreview({
  entry,
  hosts,
  publishedHosts,
  snapshot,
  onChanged,
  onClose,
}: {
  entry: LibraryItem;
  hosts: ArtifactHost[];
  publishedHosts: PublishedHost[];
  snapshot: CatalogSnapshot;
  onChanged: (serverId: string) => void;
  onClose: () => void;
}) {
  const changed = useCallback(() => onChanged(entry.serverId), [onChanged, entry.serverId]);
  if (isPublishedArtifact(entry)) {
    const computer = publishedHosts.find((host) => host.serverId === entry.serverId);
    return computer?.supported && !computer.denied ? (
      <PublishedArtifactPreview
        entry={entry}
        ports={computer.ports}
        onChanged={changed}
        onClose={onClose}
      />
    ) : null;
  }
  const host = hosts.find((candidate) => candidate.serverId === entry.serverId);
  const status = snapshot.hosts.find((candidate) => candidate.serverId === entry.serverId)?.status;
  return host && status !== "error" ? (
    <LibraryArtifactPreview entry={entry} host={host} onClose={onClose} />
  ) : null;
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, backgroundColor: theme.colors.background },
}));
