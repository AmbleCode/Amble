import { useCallback, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { McpServerStatus } from "@getpaseo/protocol/messages";
import {
  SettingsCard,
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
} from "@/components/settings";
import { Alert as InlineAlert } from "@/components/ui/alert";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { AccessSection } from "./access-section";
import { ConnectAppSheet } from "./connect-app-sheet";
import { mcpServerModelFor, useMcpServer } from "./host";
import type { McpServerModel } from "./model";
import { ServerSection, UrlsSection } from "./server-section";

/** Settings → MCP Server for one host. */
export function McpServerSettings({
  serverId,
  model,
  children,
}: {
  serverId: string;
  model?: McpServerModel;
  /**
   * Amble: sections rendered after the Amble MCP Server ones, in every state, so the saved tools
   * stay reachable on a computer that is offline or too old to run the MCP Server.
   */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const resolvedModel = model ?? mcpServerModelFor(serverId);
  const state = useMcpServer(resolvedModel);

  let body: ReactNode;
  if (state.host === "offline" || state.host === "unsupported") {
    body = (
      <SettingsCard>
        <SettingsRow
          hint={t(state.host === "offline" ? "mcpServer.unavailable" : "mcpServer.unsupported")}
          testID="mcp-server-unavailable"
        />
      </SettingsCard>
    );
  } else if (state.status.kind === "error") {
    body = (
      <InlineAlert
        size="sm"
        variant="error"
        title={t("mcpServer.loadFailed", { message: state.status.message })}
      />
    );
  } else if (state.status.kind === "loading") {
    body = (
      <View style={styles.loading} testID="mcp-server-loading">
        <LoadingSpinner size="large" color={styles.spinnerColor.color} />
      </View>
    );
  } else {
    const status = state.status.value;
    body = (
      <View>
        <ServerSection model={resolvedModel} status={status} />
        <UrlsSection serverId={serverId} model={resolvedModel} status={status} />
        <AccessSection
          model={resolvedModel}
          status={status}
          signInSupported={state.signIn}
          access={state.access}
        />
        <SetupGuidesSection model={resolvedModel} status={status} signInSupported={state.signIn} />
      </View>
    );
  }
  return (
    <View>
      {body}
      {children}
    </View>
  );
}

function SetupGuidesSection({
  model,
  status,
  signInSupported,
}: {
  model: McpServerModel;
  status: McpServerStatus;
  signInSupported: boolean;
}) {
  const { t } = useTranslation();
  const [connecting, setConnecting] = useState(false);
  const openConnect = useCallback(() => setConnecting(true), []);
  const closeConnect = useCallback(() => setConnecting(false), []);

  return (
    <SettingsSection title={t("mcpServer.guides.section")}>
      <SettingsCard>
        {status.mcpUrls.length === 0 ? (
          <SettingsRow hint={t("mcpServer.guides.none")} />
        ) : (
          <SettingsDetailRow
            label={t("mcpServer.guides.connect")}
            hint={t("mcpServer.guides.connectHint")}
            onPress={openConnect}
            testID="mcp-server-connect-app"
          />
        )}
      </SettingsCard>
      <ConnectAppSheet
        model={model}
        status={status}
        signInSupported={signInSupported}
        visible={connecting}
        onClose={closeConnect}
      />
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  loading: {
    paddingVertical: theme.spacing[8],
    alignItems: "center",
  },
  spinnerColor: {
    color: theme.colors.foregroundMuted,
  },
}));
