// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ExternalBotsRequest, HostedProviderVendor } from "@getpaseo/protocol/external-bots";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  hostedError,
  hostedProviderHint,
  hostedVendorName,
  useConnectorTunnelProviders,
  useHostedAction,
  useHostedQuery,
  vendors,
  type HostedCredentials,
  type HostedProvider,
  type HostedStatus,
} from "./state";

type HostedSelection =
  | { botId: string; vendor?: undefined }
  | { vendor: HostedProviderVendor; botId?: undefined }
  | null;

const NO_PROVIDERS: HostedProvider[] = [];

export function useHostedProviderSettings(serverId: string) {
  const statusQuery = useHostedQuery<HostedStatus>(serverId, {
    action: "status",
  });
  const [selected, setSelected] = useState<HostedSelection>(null);
  const action = useHostedAction(serverId);
  const status = statusQuery.data;
  const [createdId, setCreatedId] = useState<string | null>(null);
  const shownId = selected?.botId ?? createdId;
  const provider = status?.bots.find((item) => item.id === shownId);
  const vendor = selected?.vendor;
  const title = provider?.name ?? (vendor ? "Add " + hostedVendorName(vendor) : "Hosted agent");
  return {
    supported: Boolean(status),
    connectorEnabled: status?.enabled ?? false,
    providers: status?.bots ?? NO_PROVIDERS,
    pending: action.isPending,
    openAdd: (next: HostedProviderVendor) => {
      setCreatedId(null);
      setSelected({ vendor: next });
    },
    openProvider: (botId: string) => {
      setCreatedId(null);
      setSelected({ botId });
    },
    setEnabled: (botId: string, enabled: boolean) =>
      action.mutate({ action: "set_paused", botId, paused: !enabled }),
    error: action.isError
      ? hostedError(action.error, "Could not change the hosted provider.")
      : null,
    sheet:
      status && selected ? (
        <AdaptiveModalSheet
          visible
          onClose={() => setSelected(null)}
          header={{ title }}
          desktopMaxWidth={600}
          snapPoints={["75%", "95%"]}
          testID="hosted-provider-settings"
        >
          <HostedSettingsForm
            key={selected.botId ?? selected.vendor}
            serverId={serverId}
            status={status}
            vendor={selected.vendor}
            provider={provider}
            onClose={() => setSelected(null)}
            onCreated={setCreatedId}
          />
        </AdaptiveModalSheet>
      ) : null,
  };
}

const OWN_ADDRESS = "own";
const TUNNELS = [
  { value: "tailscale-funnel", label: "Tailscale", disabled: false },
  { value: "cloudflared", label: "Cloudflare", disabled: true },
] as const;

/** What the Tailscale tunnel needs and how it is doing. Choosing one starts nothing by itself. */
function TunnelChoiceNotes({
  serverId,
  status,
  choice,
}: {
  serverId: string;
  status: HostedStatus;
  choice: (typeof TUNNELS)[number];
}) {
  const { t } = useTranslation();
  const providers = useConnectorTunnelProviders(serverId, true);
  const availability = providers?.find((item) => item.id === choice.value)?.availability;
  const tunnel = status.tunnel?.providerId === choice.value ? status.tunnel : null;
  return (
    <>
      <Text style={styles.meta}>{t("hostedConnector.internet")}</Text>
      <Text style={styles.meta}>{t("hostedConnector.tailscaleNeeds")}</Text>
      {availability?.status === "unavailable" ? (
        <Text style={styles.warning}>
          {t("hostedConnector.notReady", {
            reason: [availability.reason, availability.fixHint].filter(Boolean).join(" "),
          })}
        </Text>
      ) : null}
      {tunnel?.state === "connecting" || tunnel?.state === "reconnecting" ? (
        <Text style={styles.meta}>{t("hostedConnector.connecting")}</Text>
      ) : null}
      {tunnel?.state === "error" ? (
        <Text style={styles.warning}>
          {t("hostedConnector.tunnelFailed", { reason: tunnel.error ?? "" })}
        </Text>
      ) : null}
    </>
  );
}

/** Save, turn on and turn off. A chosen tunnel starts only from "Turn on". */
function ConnectorActions({
  status,
  origin,
  tunnelId,
  blocked,
  switching,
  pending,
  apply,
}: {
  status: HostedStatus;
  origin: string;
  tunnelId: string | null;
  /** The chosen tunnel cannot be turned on from here. */
  blocked: boolean;
  switching: boolean;
  pending: boolean;
  apply: (request: ExternalBotsRequest) => void;
}) {
  const { t } = useTranslation();
  const canTurnOn = tunnelId
    ? !status.enabled || switching || status.tunnel?.state === "error"
    : !status.enabled;
  return (
    <View style={styles.actions}>
      {tunnelId ? null : (
        <Button
          variant="outline"
          disabled={!origin || pending}
          onPress={() =>
            apply({ action: "configure", enabled: status.enabled, publicBaseUrl: origin })
          }
        >
          {t("hostedConnector.save")}
        </Button>
      )}
      {canTurnOn ? (
        <Button
          variant="outline"
          disabled={blocked || (!tunnelId && !origin) || pending}
          onPress={() =>
            apply({
              action: "configure",
              enabled: true,
              ...(tunnelId ? { tunnelProviderId: tunnelId } : { publicBaseUrl: origin }),
            })
          }
        >
          {t("hostedConnector.turnOn")}
        </Button>
      ) : null}
      {status.enabled ? (
        <Button
          variant="outline"
          disabled={pending}
          onPress={() => apply({ action: "configure", enabled: false })}
        >
          {t("hostedConnector.turnOff")}
        </Button>
      ) : null}
    </View>
  );
}

function ConnectorAddressCard({
  serverId,
  status,
  origin,
  setOrigin,
  pending,
  apply,
}: {
  serverId: string;
  status: HostedStatus;
  origin: string;
  setOrigin: (value: string) => void;
  pending: boolean;
  apply: (request: ExternalBotsRequest) => void;
}) {
  const { t } = useTranslation();
  const applied = status.tunnelProviderId ?? OWN_ADDRESS;
  const [selected, setSelected] = useState<string>(applied);
  const tunnel = TUNNELS.find((item) => item.value === selected);
  // The tunnel reports its address after the request returns.
  useHostedQuery<HostedStatus>(
    serverId,
    { action: "status" },
    status.enabled &&
      TUNNELS.some((item) => item.value === status.tunnelProviderId && !item.disabled) &&
      status.tunnel?.state !== "ready",
    2_000,
  );
  const options = [...TUNNELS, { value: OWN_ADDRESS, label: t("hostedConnector.own") }];
  return (
    <SettingsCard>
      <View style={styles.fields}>
        {status.tunnelChoices ? (
          <SegmentedControl
            options={options}
            value={selected}
            onValueChange={setSelected}
            wrap
            testID="connector-address-choice"
          />
        ) : null}
        {status.tunnelChoices ? (
          <Text style={styles.meta}>{t("hostedConnector.cloudflareOff")}</Text>
        ) : null}
        {tunnel && status.tunnelLocalOnly && !tunnel.disabled ? (
          <Text style={styles.warning}>{t("hostedConnector.localOnly")}</Text>
        ) : null}
        {tunnel ? (
          tunnel.disabled ? null : (
            <TunnelChoiceNotes serverId={serverId} status={status} choice={tunnel} />
          )
        ) : (
          <Field label={t("hostedConnector.address")} hint={t("hostedConnector.addressHint")}>
            <FormTextInput
              initialValue={origin}
              onChangeText={setOrigin}
              accessibilityLabel={t("hostedConnector.address")}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </Field>
        )}
        <ConnectorActions
          status={status}
          origin={origin.trim()}
          tunnelId={tunnel?.value ?? null}
          blocked={Boolean(tunnel && (tunnel.disabled || status.tunnelLocalOnly))}
          switching={selected !== applied}
          pending={pending}
          apply={apply}
        />
        {!tunnel && status.localUrl ? (
          <Text selectable style={styles.meta}>
            {t("hostedConnector.tunnelTarget", { url: status.localUrl })}
          </Text>
        ) : null}
        {status.connectorUrl && selected === applied ? (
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
  vendor,
  pending,
  apply,
  onCreated,
}: {
  vendor: HostedProviderVendor;
  pending: boolean;
  apply: (request: ExternalBotsRequest, after?: (result: unknown) => void) => void;
  onCreated: (credentials: HostedCredentials) => void;
}) {
  const [name, setName] = useState(() => hostedVendorName(vendor));
  return (
    <SettingsCard>
      <View style={styles.fields}>
        <Field label="Provider name">
          <FormTextInput
            initialValue={hostedVendorName(vendor)}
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
  const { t } = useTranslation();
  // ChatGPT signs in with OAuth only; a token there would send the person down a dead end.
  const oauthOnly = credentials.bot.vendor === "chatgpt";
  return (
    <SettingsCard>
      <View style={styles.fields}>
        <Text style={styles.cardTitle}>
          {t("hostedConnector.pair", { name: credentials.bot.name })}
        </Text>
        <Text style={styles.meta}>{t("hostedConnector.pairHint")}</Text>
        {oauthOnly ? (
          <Text style={styles.meta}>{t("hostedConnector.oauthOnly")}</Text>
        ) : (
          <Text selectable style={styles.meta}>
            {t("hostedConnector.bearer", { value: credentials.token })}
          </Text>
        )}
        <Text selectable style={styles.meta}>
          {t("hostedConnector.consentKey", { value: credentials.consentKey })}
        </Text>
        <Button variant="outline" onPress={onHide}>
          {t("hostedConnector.hide")}
        </Button>
      </View>
    </SettingsCard>
  );
}

function HostedSettingsForm({
  serverId,
  status,
  vendor = "other",
  provider,
  onClose,
  onCreated,
}: {
  serverId: string;
  status: HostedStatus;
  vendor?: HostedProviderVendor;
  provider?: HostedProvider;
  onClose: () => void;
  onCreated?: (botId: string) => void;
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
        serverId={serverId}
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
          vendor={vendor}
          pending={action.isPending}
          apply={apply}
          onCreated={(createdCredentials) => {
            setCreated(createdCredentials.bot);
            setCredentials(createdCredentials);
            onCreated?.(createdCredentials.bot.id);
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

const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[3] },
  fields: { padding: theme.spacing[4], gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  cardTitle: {
    color: theme.colors.foreground,
    fontSize: 15,
    fontWeight: "600",
  },
  meta: { color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 18 },
  warning: { color: theme.colors.destructive, fontSize: 13, lineHeight: 18 },
}));
