import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { confirmDialog } from "@/utils/confirm-dialog";
import { openExternalUrl } from "@/utils/open-external-url";
import { AppMarkTile } from "./icons";
import {
  connectorErrorText,
  connectorHost,
  connectorKeyHintHost,
  connectorRequirements,
  connectorStatus,
  connectorText,
  riskTextKey,
} from "./model";
import type { ConnectorFeedback } from "./use-agent-apps";
import type { ConnectorsManageInput } from "./use-connectors";
import { ConnectorTools } from "./tools-section";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  connectorText(t, key, values);

/** One app: what it needs, how to connect it, and the lifecycle actions the host offers. */
export function ConnectorSheet({
  row,
  serverId,
  computerName,
  active,
  pending,
  feedback,
  onClose,
  onManage,
  onOpenAccount,
}: {
  row: ConnectorRow;
  /** The selected computer; its tool list is shown once the app is connected (ADR-0334). */
  serverId?: string;
  computerName: string;
  active: boolean;
  pending: boolean;
  feedback: ConnectorFeedback | null;
  onClose(): void;
  onManage(input: Omit<ConnectorsManageInput, "connectorId">): void;
  /** Present when this app also has an account connection on the same page. */
  onOpenAccount?(): void;
}) {
  const { t } = useTranslation();
  const { definition, account } = row;
  const status = connectorStatus(account);
  const [authMode, setAuthMode] = useState<"oauth2" | "key">(
    definition.authKinds.includes("oauth2") ? "oauth2" : "key",
  );
  const [key, setKey] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const header = useMemo(() => ({ title: definition.name }), [definition.name]);
  const requirements = useMemo(() => connectorRequirements(definition), [definition]);
  const busy = pending || !active;
  const connectedish = account.state !== "not-connected";
  const canRemove = connectedish || account.keySaved || account.managedServer;
  const canTest = connectedish || account.keySaved;
  const isOauth = account.authKind === "oauth2" || authMode === "oauth2";
  const oauthReady = !definition.requiresOwnOAuthClient || clientId.trim().length > 0;
  const keyReady = key.trim().length > 0;
  const connectLabel = (name: string) => tx(t, "connectOAuth", { name });

  const manage = useCallback(
    (input: Omit<ConnectorsManageInput, "connectorId">) => {
      if (active && !pending) onManage(input);
    },
    [active, pending, onManage],
  );
  const remove = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: tx(t, "removeConfirmTitle", { name: definition.name }),
      message: tx(t, "removeConfirmBody"),
      confirmLabel: tx(t, "remove"),
      destructive: true,
    });
    if (confirmed) onManage({ action: "delete" });
  }, [definition.name, onManage, t]);

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      desktopMaxWidth={560}
      testID={`connector-sheet-${definition.id}`}
    >
      <View style={styles.sheet} accessibilityLiveRegion="polite">
        <View style={styles.identity}>
          <AppMarkTile id={definition.id} name={definition.name} size="sheet" />
          <StatusBadge label={tx(t, status.key)} variant={status.tone} />
        </View>
        <Text style={styles.body}>{definition.description}</Text>
        <Text style={styles.muted}>{tx(t, "endpoint", { host: connectorHost(definition) })}</Text>
        {requirements.length > 0 ? (
          <View style={styles.block}>
            <Text style={styles.heading}>{tx(t, "requirements")}</Text>
            {requirements.map((requirement) => (
              <Text
                key={`${requirement.key}-${JSON.stringify(requirement.values)}`}
                style={styles.body}
              >
                {tx(t, requirement.key, requirement.values)}
              </Text>
            ))}
          </View>
        ) : null}
        <Text style={styles.muted}>
          {definition.kindHints.map((kind) => tx(t, riskTextKey(kind))).join(" · ")}
        </Text>
        {feedback && !feedback.ok && feedback.code ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {connectorErrorText(t, feedback.code)}
          </Text>
        ) : null}
        {feedback?.ok && account.state === "pending" ? (
          <Text style={styles.muted}>{tx(t, "pendingHint", { computer: computerName })}</Text>
        ) : null}

        {account.state === "not-connected" ? (
          <View style={styles.block}>
            {definition.authKinds.length > 1 ? (
              <View style={styles.row}>
                <Button
                  size="sm"
                  variant={authMode === "oauth2" ? "default" : "outline"}
                  onPress={() => setAuthMode("oauth2")}
                  disabled={busy}
                >
                  {tx(t, "connectOAuth", { name: definition.name })}
                </Button>
                <Button
                  size="sm"
                  variant={authMode === "key" ? "default" : "outline"}
                  onPress={() => setAuthMode("key")}
                  disabled={busy}
                >
                  {tx(t, "connectKey")}
                </Button>
              </View>
            ) : null}
            {isOauth ? (
              <View style={styles.block}>
                {definition.requiresOwnOAuthClient ? (
                  <>
                    <Field label={tx(t, "clientId")}>
                      <FormTextInput
                        size="sm"
                        initialValue=""
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry={false}
                        accessibilityLabel={tx(t, "clientId")}
                        onChangeText={setClientId}
                        editable={!busy}
                      />
                    </Field>
                    <Field label={tx(t, "clientSecret")}>
                      <FormTextInput
                        size="sm"
                        initialValue=""
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry
                        accessibilityLabel={tx(t, "clientSecret")}
                        onChangeText={setClientSecret}
                        editable={!busy}
                      />
                    </Field>
                  </>
                ) : (
                  <Text style={styles.muted}>{tx(t, "oauthOn", { computer: computerName })}</Text>
                )}
                <Button
                  onPress={() =>
                    manage({
                      action: "connect",
                      ...(clientId.trim() ? { clientId: clientId.trim() } : {}),
                      ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
                    })
                  }
                  disabled={busy || !oauthReady}
                >
                  {connectLabel(definition.name)}
                </Button>
              </View>
            ) : (
              <View style={styles.block}>
                <Field label={tx(t, "keyLabel", { name: definition.name })}>
                  <FormTextInput
                    size="sm"
                    initialValue=""
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    accessibilityLabel={tx(t, "keyLabel", { name: definition.name })}
                    onChangeText={setKey}
                    editable={!busy}
                    placeholder={tx(t, "keyLabel", { name: definition.name })}
                  />
                </Field>
                <Text style={styles.muted}>{tx(t, "keyHint")}</Text>
                {definition.apiKey ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onPress={() => void openExternalUrl(definition.apiKey!.hintUrl)}
                  >
                    {tx(t, "keyAt", { host: connectorKeyHintHost(definition) })}
                  </Button>
                ) : null}
                <Button
                  onPress={() => manage({ action: "connect", key: key.trim() })}
                  disabled={busy || !keyReady}
                >
                  {tx(t, "connectKey")}
                </Button>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.row}>
            {canTest ? (
              <Button
                size="sm"
                variant="outline"
                onPress={() => manage({ action: "test" })}
                disabled={busy}
              >
                {tx(t, "test")}
              </Button>
            ) : null}
            {account.authKind === "oauth2" ? (
              <Button
                size="sm"
                variant="outline"
                onPress={() => manage({ action: "refresh" })}
                disabled={busy}
              >
                {tx(t, "refreshSignIn")}
              </Button>
            ) : null}
            {connectedish ? (
              <Button
                size="sm"
                variant="outline"
                onPress={() => manage({ action: "disconnect" })}
                disabled={busy}
              >
                {tx(t, "disconnect")}
              </Button>
            ) : null}
          </View>
        )}
        {canRemove ? (
          <Button size="sm" variant="ghost" onPress={() => void remove()} disabled={busy}>
            {tx(t, "remove")}
          </Button>
        ) : null}
        {account.state === "connected" && !account.verified ? (
          <Text style={styles.muted}>{tx(t, "testUnsupported")}</Text>
        ) : null}
        {serverId && account.state === "connected" ? (
          <ConnectorTools serverId={serverId} row={row} computerName={computerName} />
        ) : null}
        <Button size="sm" variant="ghost" onPress={() => void openExternalUrl(definition.docsUrl)}>
          {tx(t, "docs")}
        </Button>
        {onOpenAccount ? (
          <Button size="sm" variant="ghost" onPress={onOpenAccount}>
            {tx(t, "openAccount")}
          </Button>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  sheet: { gap: theme.spacing[4] },
  block: { gap: theme.spacing[3] },
  identity: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.base, fontWeight: "600" },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
