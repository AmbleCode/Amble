// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import Cloud from "lucide-react-native/icons/cloud";
import { useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { ExternalBotsRequest, HostedProviderVendor } from "@getpaseo/protocol/external-bots";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsDetailRow, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import {
  hostedError,
  hostedProviderHint,
  useHostedAction,
  useHostedQuery,
  vendors,
  type HostedCredentials,
  type HostedProvider,
  type HostedStatus,
} from "./state";

const CloudIcon = withUnistyles(Cloud, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));

type HostedDraft = string | null;

export function useHostedProviderSettings(serverId: string) {
  const statusQuery = useHostedQuery<HostedStatus>(serverId, { action: "status" });
  const [selected, setSelected] = useState<HostedDraft>(null);
  const action = useHostedAction(serverId);
  const status = statusQuery.data;
  const provider = status?.bots.find((item) => item.id === selected);
  return {
    supported: Boolean(status),
    openAdd: () => setSelected("add"),
    rows: status
      ? status.bots.map((item) => (
          <SettingsDetailRow
            key={item.id}
            leading={<CloudIcon />}
            label={item.name}
            hint={
              vendors[item.vendor].label + " \u00b7 " + hostedProviderHint(item, status.enabled)
            }
            onPress={() => setSelected(item.id)}
            testID={"hosted-provider-" + item.id}
            control={
              <Switch
                accessibilityLabel={"Enable " + item.name}
                value={item.enabled && !item.paused}
                disabled={action.isPending || !item.enabled}
                onValueChange={(enabled) =>
                  action.mutate({ action: "set_paused", botId: item.id, paused: !enabled })
                }
              />
            }
          />
        ))
      : null,
    error: action.isError
      ? hostedError(action.error, "Could not change the hosted provider.")
      : null,
    sheet:
      status && selected ? (
        <AdaptiveModalSheet
          visible
          onClose={() => setSelected(null)}
          header={{ title: provider?.name ?? "Add hosted provider" }}
          desktopMaxWidth={600}
          snapPoints={["75%", "95%"]}
          testID="hosted-provider-settings"
        >
          <HostedSettingsForm
            key={selected}
            serverId={serverId}
            status={status}
            provider={provider}
            onClose={() => setSelected(null)}
          />
        </AdaptiveModalSheet>
      ) : null,
  };
}

function HostedSettingsForm({
  serverId,
  status,
  provider,
  onClose,
}: {
  serverId: string;
  status: HostedStatus;
  provider?: HostedProvider;
  onClose: () => void;
}) {
  const action = useHostedAction(serverId);
  const [vendor, setVendor] = useState<HostedProviderVendor>("grok-bot");
  const [name, setName] = useState("");
  const [origin, setOrigin] = useState(status.publicBaseUrl ?? "");
  const [wakeUrl, setWakeUrl] = useState(provider?.wake?.url ?? "");
  const [wakeToken, setWakeToken] = useState("");
  const [wakeVersion, setWakeVersion] = useState(0);
  const [credentials, setCredentials] = useState<HostedCredentials | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [created, setCreated] = useState<HostedProvider | null>(null);
  const current =
    provider ??
    (created ? (status.bots.find((item) => item.id === created.id) ?? created) : undefined);
  const apply = (request: ExternalBotsRequest, after?: (result: unknown) => void) => {
    action.mutate(request, { onSuccess: after });
  };
  const wakeType = current ? vendors[current.vendor].wake : null;

  return (
    <View style={styles.form}>
      <SettingsCard>
        <View style={styles.fields}>
          <Field
            label="Public HTTPS origin"
            hint="Use your own HTTPS proxy or tunnel. Forward only the Amble Connector routes."
          >
            <FormTextInput
              initialValue={origin}
              onChangeText={setOrigin}
              accessibilityLabel="Public HTTPS origin"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>
          <View style={styles.actions}>
            <Button
              variant="outline"
              disabled={!origin.trim() || action.isPending}
              onPress={() =>
                apply({
                  action: "configure",
                  enabled: status.enabled,
                  publicBaseUrl: origin.trim(),
                })
              }
            >
              Save address
            </Button>
            <Button
              variant="outline"
              disabled={(!status.enabled && !origin.trim()) || action.isPending}
              onPress={() =>
                apply({
                  action: "configure",
                  enabled: !status.enabled,
                  ...(status.enabled ? {} : { publicBaseUrl: origin.trim() }),
                })
              }
            >
              {status.enabled ? "Turn off connector" : "Turn on connector"}
            </Button>
          </View>
          {status.connectorUrl ? (
            <Text selectable style={settingsStyles.rowHint}>
              {status.connectorUrl}
            </Text>
          ) : null}
        </View>
      </SettingsCard>

      {current ? (
        <SettingsCard>
          <SettingsRow
            label={vendors[current.vendor].label}
            hint={hostedProviderHint(current, status.enabled)}
          />
          {current.lastSeenAt ? (
            <SettingsRow
              label="Last contact"
              hint={new Date(current.lastSeenAt).toLocaleString()}
            />
          ) : null}
          {current.nextCheckInAt ? (
            <SettingsRow
              label="Expected check-in"
              hint={new Date(current.nextCheckInAt).toLocaleString()}
            />
          ) : null}
          {current.vendor === "chatgpt" ? (
            <SettingsRow hint="Use a custom MCP plugin and subscribe from an eligible dot to wake it on new work." />
          ) : null}
          {current.vendor === "gemini" ? (
            <SettingsRow hint="Gemini may ask for confirmation before claiming or reporting work." />
          ) : null}
          {current.vendor === "muse" ? (
            <SettingsRow hint="Ask Muse to create a custom connector. MCP compatibility depends on your account." />
          ) : null}
          {current.vendor === "claude-duet" ? (
            <SettingsRow hint="Connect in Claude if your Duet account supports custom connectors, then set up a check-in routine there." />
          ) : null}
          {wakeType ? (
            <View style={styles.fields}>
              <Field
                label={wakeType + " URL"}
                hint={
                  current.vendor === "claude-code-routine"
                    ? "Use the Anthropic fire URL. Tell the scheduled task to call check_in in its saved prompt."
                    : "Copy the webhook URL from your Grok Bot routine."
                }
              >
                <FormTextInput
                  initialValue={wakeUrl}
                  resetKey={wakeVersion}
                  onChangeText={setWakeUrl}
                  autoCapitalize="none"
                  accessibilityLabel={wakeType + " URL"}
                />
              </Field>
              <Field label="Wake token">
                <FormTextInput
                  key={wakeVersion}
                  initialValue=""
                  onChangeText={setWakeToken}
                  accessibilityLabel="Wake token"
                  secureTextEntry
                />
              </Field>
              <View style={styles.actions}>
                <Button
                  variant="outline"
                  disabled={action.isPending || !wakeUrl.trim() || !wakeToken.trim()}
                  onPress={() =>
                    apply(
                      {
                        action: "set_wake",
                        botId: current.id,
                        wake:
                          current.vendor === "grok-bot"
                            ? {
                                kind: "grok-routine-webhook",
                                url: wakeUrl.trim(),
                                token: wakeToken.trim(),
                              }
                            : {
                                kind: "claude-code-routine",
                                fireUrl: wakeUrl.trim(),
                                token: wakeToken.trim(),
                              },
                      },
                      () => {
                        setWakeToken("");
                        setWakeVersion((value) => value + 1);
                      },
                    )
                  }
                >
                  Save wake
                </Button>
                {current.wake ? (
                  <Button
                    variant="ghost"
                    disabled={action.isPending}
                    onPress={() =>
                      apply(
                        {
                          action: "set_wake",
                          botId: current.id,
                          wake: null,
                        },
                        () => {
                          setWakeUrl("");
                          setWakeToken("");
                          setWakeVersion((value) => value + 1);
                        },
                      )
                    }
                  >
                    Clear wake
                  </Button>
                ) : null}
              </View>
            </View>
          ) : null}
          <SettingsRow
            label="Credentials"
            hint="Rotating revokes the current connector sign-in."
            stackOnCompact
          >
            <Button
              variant="outline"
              disabled={action.isPending}
              onPress={() =>
                apply({ action: "rotate_tokens", botId: current.id }, (result) =>
                  setCredentials(result as HostedCredentials),
                )
              }
            >
              Rotate credentials
            </Button>
          </SettingsRow>
          <SettingsRow
            label="Remove provider"
            hint={
              confirmRemove
                ? "This revokes credentials and deletes the provider's saved tasks, chats and questions."
                : undefined
            }
            stackOnCompact
          >
            {confirmRemove ? (
              <Button variant="ghost" onPress={() => setConfirmRemove(false)}>
                Cancel
              </Button>
            ) : null}
            <Button
              variant="outline"
              disabled={action.isPending}
              onPress={() => {
                if (confirmRemove) apply({ action: "remove_bot", botId: current.id }, onClose);
                else setConfirmRemove(true);
              }}
            >
              {confirmRemove ? "Confirm removal" : "Remove"}
            </Button>
          </SettingsRow>
        </SettingsCard>
      ) : (
        <SettingsCard>
          <View style={styles.fields}>
            <SelectField
              label="Hosted provider"
              value={vendor}
              selectedDisplay={{ label: vendors[vendor].label }}
              options={Object.entries(vendors).map(([id, details]) => ({
                id,
                value: id,
                label: details.label,
              }))}
              onChange={(value) => setVendor(value as HostedProviderVendor)}
              placeholder="Choose a vendor"
              emptyText="No hosted providers"
            />
            <Field label="Provider name">
              <FormTextInput
                initialValue=""
                onChangeText={setName}
                maxLength={80}
                accessibilityLabel="Provider name"
              />
            </Field>
            <Button
              disabled={action.isPending || !name.trim()}
              onPress={() =>
                apply({ action: "create_bot", name: name.trim(), vendor }, (result) => {
                  const createdCredentials = result as HostedCredentials;
                  setCreated(createdCredentials.bot);
                  setCredentials(createdCredentials);
                })
              }
            >
              Add provider
            </Button>
          </View>
        </SettingsCard>
      )}
      {credentials ? (
        <SettingsCard>
          <View style={styles.fields}>
            <Text style={settingsStyles.rowTitle}>Pair {credentials.bot.name}</Text>
            <Text style={settingsStyles.rowHint}>
              Add the connector URL in the vendor app. Copy these credentials now. They are shown
              once.
            </Text>
            <Text selectable style={settingsStyles.rowHint}>
              Bearer token: {credentials.token}
            </Text>
            <Text selectable style={settingsStyles.rowHint}>
              OAuth consent key: {credentials.consentKey}
            </Text>
            <Button variant="outline" onPress={() => setCredentials(null)}>
              Hide credentials
            </Button>
          </View>
        </SettingsCard>
      ) : null}
      {action.isError ? (
        <SettingsRow
          error={hostedError(action.error, "Could not save hosted provider settings.")}
        />
      ) : null}
    </View>
  );
}

export function HostedCatalogRow({ onPress }: { onPress: () => void }) {
  return (
    <SettingsCard>
      <SettingsDetailRow
        leading={<CloudIcon />}
        label="Hosted agent"
        hint="Grok Bot, ChatGPT dots, Gemini, Meta Muse, Claude Duet and Claude Code scheduled tasks"
        onPress={onPress}
        testID="add-hosted-provider"
      />
    </SettingsCard>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[3] },
  fields: { padding: theme.spacing[4], gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
