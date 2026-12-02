import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { buildRoutingCatalog } from "./catalog";
import { createHostAmbleRoutingClient, type AmbleRoutingDaemonClient } from "./host-client";
import { AmbleRoutingPanel } from "./amble-routing-panel";
import { routingAvailability } from "./routing-model";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import { createRoutingController } from "./routing-controller";
import { AmbleRoutingError, type AmbleRoutingClient } from "./types";

export interface AmbleRoutingViewProps {
  serverId: string;
  /** Default on, per the legal review: extra subscription logins are manual-only. */
  showSubscriptionLoginWarning?: boolean;
  onOpenConnections?: () => void;
}

/**
 * Host wiring for the routing list. The capability is gated once on
 * `server_info.features.ambleRouting`; a host without it gets the update message and no controls.
 * The body is keyed by host so a retained panel can never show or save another host's list.
 */
export function AmbleRoutingView(props: AmbleRoutingViewProps) {
  const { t } = useTranslation();
  const supported = useHostFeature(props.serverId, "ambleRouting");
  const { entries } = useProvidersSnapshot(props.serverId, { enabled: !supported });
  const availability = routingAvailability({
    supported,
    providerListed: entries?.some((entry) => entry.provider === LYRE_ROUTING_PROVIDER_ID) === true,
  });
  if (availability === "denied") {
    return (
      <View style={styles.state} testID="amble-routing-state-denied">
        <Text style={styles.title} accessibilityRole="header">
          {t("ambleRouting.state.deniedTitle")}
        </Text>
        <Text style={styles.muted}>{t("ambleRouting.state.deniedBody")}</Text>
      </View>
    );
  }
  if (availability === "unsupported") {
    return (
      <View style={styles.state} testID="amble-routing-state-unsupported">
        <Text style={styles.title} accessibilityRole="header">
          {t("ambleRouting.state.unsupportedTitle")}
        </Text>
        <Text style={styles.muted}>{t("ambleRouting.state.unsupportedBody")}</Text>
      </View>
    );
  }
  return <AmbleRoutingHostBody key={props.serverId} {...props} />;
}

function AmbleRoutingHostBody({
  serverId,
  showSubscriptionLoginWarning,
  onOpenConnections,
}: AmbleRoutingViewProps) {
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const connected = useHostRuntimeIsConnected(serverId);
  const daemon = useHostRuntimeClient(serverId);
  const daemonRef = useRef(daemon);
  daemonRef.current = daemon;
  const { entries } = useProvidersSnapshot(serverId, { enabled: visible });
  const catalog = useMemo(() => buildRoutingCatalog(entries), [entries]);

  // The client reads the current connection per call, so a reconnect needs no new controller.
  const client = useMemo<AmbleRoutingClient>(() => {
    const current = () => {
      const active = daemonRef.current as unknown as AmbleRoutingDaemonClient | null;
      if (!active) throw new AmbleRoutingError("offline");
      return createHostAmbleRoutingClient(active);
    };
    return {
      getList: () => current().getList(),
      saveList: (list, revision) => current().saveList(list, revision),
      getUsage: () => current().getUsage(),
    };
  }, []);
  const [controller] = useState(() => createRoutingController({ client }));
  useEffect(() => () => controller.close(), [controller]);

  // Load on first visibility, and again when a connection returns after a failed load.
  const started = useRef(false);
  useEffect(() => {
    if (!visible || !connected) return;
    const phase = controller.getState().load.phase;
    if (!started.current || phase === "error") {
      started.current = true;
      void controller.load();
    }
  }, [connected, controller, visible]);

  if (!connected) {
    return (
      <View style={styles.state} testID="amble-routing-state-offline">
        <Text style={styles.title} accessibilityRole="header">
          {t("ambleRouting.state.offlineTitle")}
        </Text>
        <Text style={styles.muted}>{t("ambleRouting.state.offlineBody")}</Text>
      </View>
    );
  }
  return (
    <AmbleRoutingPanel
      controller={controller}
      catalog={catalog}
      showSubscriptionLoginWarning={showSubscriptionLoginWarning}
      visible={visible}
      onOpenConnections={onOpenConnections}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  state: { gap: theme.spacing[2], alignItems: "flex-start", paddingVertical: theme.spacing[4] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
