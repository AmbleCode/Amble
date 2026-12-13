import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import {
  AppStreamViewer,
  RenderedAppViewer,
  SharedBuildDownloads,
  HostedSharedNativeViewer,
  SharedAppAboutSheet,
  BlockedSendersSection,
} from "@/features/mobile-viewer/client-preview/hosted/index";
import type {
  AppStreamClient,
  StreamSafetyClient,
} from "@/features/mobile-viewer/client-preview/hosted/index";
import { isLocalPreviewHost } from "@/utils/local-preview-origin";

/**
 * Shared apps for a browser that is not on the host's own machine.
 *
 * On a loopback origin the existing received-apps screen owns this: the viewer
 * URL it gets is a loopback address and an iframe is the right surface. From a
 * phone browser there is no loopback to aim at, so a share the owner gave a
 * stream source is watched as a WebRTC stream instead. This route is that
 * surface, and it deliberately offers nothing else: no host list, no agents, no
 * source, no terminals. The only authority behind it is one app-only credential.
 *
 * A saved app with no stream source is listed as view-only-in-Amble rather than
 * opened, because its viewer cannot be reached from here.
 */

const container = { flex: 1, padding: 24, gap: 12 } as const;
const fill = { flex: 1 } as const;
const row = { padding: 16, borderWidth: 1, borderColor: "#333", borderRadius: 12 } as const;

function connectionLabel(entry: ReturnType<AppStreamClient["connections"]>[number]): string {
  if (entry.renderedPreview) return "App";
  if (entry.nativePreview || entry.streamSourceId) return "Live";
  if (entry.buildDownloads) return "Build files";
  return "View only in Amble";
}

function SharedAppRow({
  entry,
  onOpen,
  client,
}: {
  entry: ReturnType<AppStreamClient["connections"]>[number];
  onOpen: (connectionId: string) => void;
  client: StreamSafetyClient;
}) {
  const [about, setAbout] = useState(false);
  const showAbout = useCallback(() => setAbout(true), []);
  const hideAbout = useCallback(() => setAbout(false), []);
  const open = useCallback(() => onOpen(entry.connectionId), [onOpen, entry.connectionId]);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        onPress={open}
        style={row}
        testID={`shared-app-${entry.connectionId}`}
      >
        <Text>{entry.label}</Text>
        <Text>{connectionLabel(entry)}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={showAbout}>
        <Text>About {entry.label}</Text>
      </Pressable>
      {about ? (
        <SharedAppAboutSheet
          connectionId={entry.connectionId}
          label={entry.label}
          safetyBridge={client}
          onClose={hideAbout}
        />
      ) : null}
    </View>
  );
}

function useAppStreamClient(): StreamSafetyClient | null {
  const [client, setClient] = useState<StreamSafetyClient | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    if (isLocalPreviewHost(window.location)) return;
    let active = true;
    void import("@/utils/app-stream-client.web").then((module) => {
      if (active) setClient(module.getAppStreamClient(window.localStorage) ?? null);
      return undefined;
    });
    return () => {
      active = false;
    };
  }, []);
  return client;
}

export default function SharedAppRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ app?: string | string[] }>();
  const client = useAppStreamClient();
  const [apps, setApps] = useState<ReturnType<AppStreamClient["connections"]>>([]);
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(new Set<string>());
  const [safetyFailed, setSafetyFailed] = useState(false);
  const [about, setAbout] = useState(false);
  const showAbout = useCallback(() => setAbout(true), []);
  const hideAbout = useCallback(() => setAbout(false), []);

  useEffect(() => {
    if (!client) return;
    let revision = 0;
    let active = true;
    const refresh = () => {
      const captured = ++revision;
      const saved = client.connections();
      void Promise.all(
        saved.map(async (entry) => ({
          id: entry.connectionId,
          safety: await client.senderSafety?.(entry.connectionId),
        })),
      )
        .then((states) => {
          if (!active || captured !== revision) return undefined;
          setBlocked(
            new Set(states.filter((entry) => entry.safety?.blocked).map((entry) => entry.id)),
          );
          setSafetyFailed(false);
          setApps(saved);
          setReady(true);
          return undefined;
        })
        .catch(() => {
          if (active && captured === revision) {
            setSafetyFailed(true);
            setReady(true);
          }
          return undefined;
        });
    };
    refresh();
    const off = client.onSafetyChanged?.(refresh);
    // Access is meant to persist, so the saved credentials are re-proved against
    // the host on arrival rather than only at enrollment. A failure leaves the
    // card in place; opening it then reports the real reason.
    void client
      .refreshLinks()
      .then(() => {
        if (active) refresh();
        return undefined;
      })
      .catch(() => undefined);
    return () => {
      active = false;
      off?.();
    };
  }, [client]);

  const selected = useMemo(() => {
    const id = typeof params.app === "string" ? params.app : null;
    return id ? apps.find((entry) => entry.connectionId === id) : undefined;
  }, [apps, params.app]);

  const back = useCallback(() => router.replace("/viewer"), [router]);
  const openApp = useCallback(
    (connectionId: string) => router.setParams({ app: connectionId }),
    [router],
  );

  // A loopback browser keeps the iframe surface this route does not duplicate.
  if (Platform.OS === "web" && typeof window !== "undefined" && isLocalPreviewHost(window.location))
    return <Redirect href="/viewer" />;
  if (!ready) return null;
  if (!client) return <Redirect href="/welcome" />;

  const renderSelected = () => {
    if (!selected) return null;
    if (selected.renderedPreview)
      return (
        <RenderedAppViewer
          key={selected.connectionId}
          client={client}
          connectionId={selected.connectionId}
          title={selected.label}
          downloads={selected.buildDownloads}
          onBack={back}
        />
      );
    if (selected.nativePreview) {
      const native = (
        <HostedSharedNativeViewer
          client={client}
          connectionId={selected.connectionId}
          title={selected.label}
          onBack={back}
        />
      );
      if (!selected.buildDownloads) return native;
      return (
        <View style={fill}>
          <SharedBuildDownloads
            key={selected.connectionId}
            client={client}
            connectionId={selected.connectionId}
          />
          {native}
        </View>
      );
    }
    if (!selected.streamSourceId)
      return (
        <View style={container}>
          {selected.buildDownloads ? (
            <SharedBuildDownloads
              key={selected.connectionId}
              client={client}
              connectionId={selected.connectionId}
            />
          ) : null}
          <Text accessibilityRole="alert" testID="shared-app-view-only">
            {selected.buildDownloads
              ? `${selected.label} cannot be displayed by this host in this browser. Your build download access is available separately.`
              : `${selected.label} is shared for viewing inside Amble only. Ask the person who shared it to include the live stream so you can use it here.`}
          </Text>
          <Pressable accessibilityRole="button" onPress={back} testID="shared-app-back">
            <Text>Back to your apps</Text>
          </Pressable>
        </View>
      );
    const stream = (
      <AppStreamViewer
        client={client}
        connectionId={selected.connectionId}
        title={selected.label}
        onDisconnect={back}
      />
    );
    if (selected.buildDownloads)
      return (
        <View style={fill}>
          <SharedBuildDownloads
            key={selected.connectionId}
            client={client}
            connectionId={selected.connectionId}
          />
          {stream}
        </View>
      );
    return stream;
  };

  if (selected && !safetyFailed)
    return (
      <View style={fill}>
        <Pressable accessibilityRole="button" onPress={showAbout}>
          <Text>About {selected.label}</Text>
        </Pressable>
        {about ? (
          <SharedAppAboutSheet
            key={selected.connectionId}
            connectionId={selected.connectionId}
            label={selected.label}
            safetyBridge={client}
            onClose={hideAbout}
          />
        ) : null}
        {blocked.has(selected.connectionId) ? (
          <View style={container}>
            <Text>This sender is blocked on this device.</Text>
            <Pressable accessibilityRole="button" onPress={back}>
              <Text>Back to your apps</Text>
            </Pressable>
          </View>
        ) : (
          renderSelected()
        )}
      </View>
    );

  return (
    <ScrollView contentContainerStyle={container} testID="shared-app-library">
      {safetyFailed ? (
        <Text accessibilityRole="alert">
          Sender controls are unavailable. Shared viewing is paused.
          (PREVIEW_CREDENTIALS_UNAVAILABLE)
        </Text>
      ) : null}
      {apps.length === 0 ? (
        <Text testID="shared-app-empty">
          No shared apps yet. Open an invitation link, or add a computer in Amble.
        </Text>
      ) : (
        apps.map((entry) => (
          <SharedAppRow key={entry.connectionId} entry={entry} onOpen={openApp} client={client} />
        ))
      )}
      <BlockedSendersSection />
    </ScrollView>
  );
}
