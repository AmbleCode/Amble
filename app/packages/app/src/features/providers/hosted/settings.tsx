// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import Cloud from "lucide-react-native/icons/cloud";
import { useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { ExternalBotsRequest, HostedProviderVendor } from "@getpaseo/protocol/external-bots";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsDetailRow, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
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

function HostedProviderRow({
  item,
  statusEnabled,
  pending,
  onSelect,
  onToggle,
}: {
  item: HostedProvider;
  statusEnabled: boolean;
  pending: boolean;
  onSelect: (id: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
}) {
  const leading = useMemo(() => <CloudIcon />, []);
  const control = useMemo(
    () => (
      <Switch
        accessibilityLabel={"Enable " + item.name}
        value={item.enabled && !item.paused}
        disabled={pending || !item.enabled}
        onValueChange={(enabled) => onToggle(item.id, enabled)}
      />
    ),
    [item.enabled, item.id, item.name, item.paused, onToggle, pending],
  );
  return (
    <SettingsDetailRow
      leading={leading}
      label={item.name}
      hint={vendors[item.vendor].label + " \u00b7 " + hostedProviderHint(item, statusEnabled)}
      onPress={() => onSelect(item.id)}
      testID={"hosted-provider-" + item.id}
      control={control}
    />
  );
}

export function useHostedProviderSettings(serverId: string) {
  const statusQuery = useHostedQuery<HostedStatus>(serverId, { action: "status" });
  const [selected, setSelected] = useState<HostedDraft>(null);
  const action = useHostedAction(serverId);
  const status = statusQuery.data;
  const provider = status?.bots.find((item) => item.id === selected);
  const handleToggle = (botId: string, enabled: boolean) =>
    action.mutate({ action: "set_paused", botId, paused: !enabled });
  return {
    supported: Boolean(status),
    openAdd: () => setSelected("add"),
    rows: status
      ? status.bots.map((item) => (
          <HostedProviderRow
            key={item.id}
            item={item}
            statusEnabled={status.enabled}
            pending={action.isPending}
            onSelect={setSelected}
            onToggle={handleToggle}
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

function ConnectorAddressCard({
  status,
  origin,
  setOrigin,
  pending,
  apply,
}: {
  status: HostedStatus;
  origin: string;
  setOrigin: (value: string) => void;
  pending: boolean;
  apply: (request: ExternalBotsRequest) => void;
}) {
  return (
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
            disabled={!origin.trim() || pending}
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
            disabled={(!status.enabled && !origin.trim()) || pending}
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
          <Text selectable style={styles.meta}>
            {status.connectorUrl}
          </Text>
        ) : null}
      </View>
    </SettingsCard>
  );
}

const vendorHints: Partial<Record<HostedProviderVendor, string>> = {
  chatgpt: "Use a custom MCP plugin and subscribe from an eligible dot to wake it on new work.",
  gemini: "Gemini may ask for confirmation before claiming or reporting work.",
  muse: "Ask Muse to create a custom connector. MCP compatibility depends on your account.",
  "claude-duet":
    "Connect in Claude if your Duet account supports custom connectors, then set up a check-in routine there.",
};

function ProviderWakeFields({
  current,
  wakeType,
  pending,
  apply,
}: {
  current: HostedProvider;
  wakeType: string;
  pending: boolean;
  apply: (request: ExternalBotsRequest, after?: (result: unknown) => void) => void;
}) {
  const [wakeUrl, setWakeUrl] = useState(current.wake?.url ?? "");
  const [wakeToken, setWakeToken] = useState("");
  const [wakeVersion, setWakeVersion] = useState(0);
  const resetWake = (nextUrl: string) => {
    setWakeUrl(nextUrl);
    setWakeToken("");
    setWakeVersion((value) => value + 1);
  };
  return (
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
          disabled={pending || !wakeUrl.trim() || !wakeToken.trim()}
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
              () => resetWake(wakeUrl.trim()),
            )
          }
        >
          Save wake
        </Button>
        {current.wake ? (
          <Button
            variant="ghost"
            disabled={pending}
            onPress={() =>
              apply({ action: "set_wake", botId: current.id, wake: null }, () => resetWake(""))
            }
          >
            Clear wake
          </Button>
        ) : null}
      </View>
    </View>
  );
}

function ExistingProviderCard({
  status,
  current,
  pending,
  apply,
  onCredentials,
  onClose,
}: {
  status: HostedStatus;
  current: HostedProvider;
  pending: boolean;
  apply: (request: ExternalBotsRequest, after?: (result: unknown) => void) => void;
  onCredentials: (credentials: HostedCredentials) => void;
  onClose: () => void;
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const wakeType = vendors[current.vendor].wake;
  const vendorHint = vendorHints[current.vendor];
  return (
    <SettingsCard>
      <SettingsRow
        label={vendors[current.vendor].label}
        hint={hostedProviderHint(current, status.enabled)}
      />
      {current.lastSeenAt ? (
        <SettingsRow label="Last contact" hint={new Date(current.lastSeenAt).toLocaleString()} />
      ) : null}
      {current.nextCheckInAt ? (
        <SettingsRow
          label="Expected check-in"
          hint={new Date(current.nextCheckInAt).toLocaleString()}
        />
      ) : null}
      {vendorHint ? <SettingsRow hint={vendorHint} /> : null}
      {wakeType ? (
        <ProviderWakeFields current={current} wakeType={wakeType} pending={pending} apply={apply} />
      ) : null}
      <SettingsRow
        label="Credentials"
        hint="Rotating revokes the current connector sign-in."
        stackOnCompact
      >
        <Button
          variant="outline"
          disabled={pending}
          onPress={() =>
            apply({ action: "rotate_tokens", botId: current.id }, (result) =>
              onCredentials(result as HostedCredentials),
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
          disabled={pending}
          onPress={() => {
            if (confirmRemove) apply({ action: "remove_bot", botId: current.id }, onClose);
            else setConfirmRemove(true);
          }}
        >
          {confirmRemove ? "Confirm removal" : "Remove"}
        </Button>
      </SettingsRow>
    </SettingsCard>
  );
}

function AddProviderCard({
  pending,
  apply,
  onCreated,
}: {
  pending: boolean;
  apply: (request: ExternalBotsRequest, after?: (result: unknown) => void) => void;
  onCreated: (credentials: HostedCredentials) => void;
}) {
  const [vendor, setVendor] = useState<HostedProviderVendor>("grok-bot");
  const [name, setName] = useState("");
  return (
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
          disabled={pending || !name.trim()}
          onPress={() =>
            apply({ action: "create_bot", name: name.trim(), vendor }, (result) =>
              onCreated(result as HostedCredentials),
            )
          }
        >
          Add provider
        </Button>
      </View>
    </SettingsCard>
  );
}

function CredentialsCard({
  credentials,
  onHide,
}: {
  credentials: HostedCredentials;
  onHide: () => void;
}) {
  return (
    <SettingsCard>
      <View style={styles.fields}>
        <Text style={styles.cardTitle}>Pair {credentials.bot.name}</Text>
        <Text style={styles.meta}>
          Add the connector URL in the vendor app. Copy these credentials now. They are shown once.
        </Text>
        <Text selectable style={styles.meta}>
          Bearer token: {credentials.token}
        </Text>
        <Text selectable style={styles.meta}>
          OAuth consent key: {credentials.consentKey}
        </Text>
        <Button variant="outline" onPress={onHide}>
          Hide credentials
        </Button>
      </View>
    </SettingsCard>
  );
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
  const [origin, setOrigin] = useState(status.publicBaseUrl ?? "");
  const [credentials, setCredentials] = useState<HostedCredentials | null>(null);
  const [created, setCreated] = useState<HostedProvider | null>(null);
  const current =
    provider ??
    (created ? (status.bots.find((item) => item.id === created.id) ?? created) : undefined);
  const apply = (request: ExternalBotsRequest, after?: (result: unknown) => void) => {
    action.mutate(request, { onSuccess: after });
  };

  return (
    <View style={styles.form}>
      <ConnectorAddressCard
        status={status}
        origin={origin}
        setOrigin={setOrigin}
        pending={action.isPending}
        apply={apply}
      />
      {current ? (
        <ExistingProviderCard
          status={status}
          current={current}
          pending={action.isPending}
          apply={apply}
          onCredentials={setCredentials}
          onClose={onClose}
        />
      ) : (
        <AddProviderCard
          pending={action.isPending}
          apply={apply}
          onCreated={(createdCredentials) => {
            setCreated(createdCredentials.bot);
            setCredentials(createdCredentials);
          }}
        />
      )}
      {credentials ? (
        <CredentialsCard credentials={credentials} onHide={() => setCredentials(null)} />
      ) : null}
      {action.isError ? (
        <SettingsRow
          error={hostedError(action.error, "Could not save hosted provider settings.")}
        />
      ) : null}
    </View>
  );
}

export function HostedProvidersList({
  rows,
  error,
  cardStyle,
  errorStyle,
}: {
  rows: ReactNode[] | null;
  error: string | null;
  cardStyle: object;
  errorStyle: object;
}) {
  return (
    <>
      {rows?.length ? <View style={cardStyle}>{rows}</View> : null}
      {error ? (
        <Text accessibilityRole="alert" style={errorStyle}>
          {error}
        </Text>
      ) : null}
    </>
  );
}

export function HostedCatalogRow({
  supported = true,
  onPress,
}: {
  supported?: boolean;
  onPress: () => void;
}) {
  const leading = useMemo(() => <CloudIcon />, []);
  if (!supported) return null;
  return (
    <SettingsCard>
      <SettingsDetailRow
        leading={leading}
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
  cardTitle: { color: theme.colors.foreground, fontSize: 15, fontWeight: "600" },
  meta: { color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 18 },
}));
