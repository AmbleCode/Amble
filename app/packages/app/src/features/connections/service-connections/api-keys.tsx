import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSwitch,
} from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { confirmDialog } from "@/utils/confirm-dialog";
import { settingsSheetNote } from "./sheet-note";

interface ApiKeyDefinition {
  name: string;
  secretId: string;
  origin: string;
  auth: { type: "bearer" } | { type: "header"; header: string };
  readable: boolean;
}

interface Secret {
  id: string;
  name: string;
}

type Action =
  | { action: "connect"; token: string }
  | { action: "list_secrets" }
  | { action: "save"; key: ApiKeyDefinition }
  | { action: "remove"; name: string };

function apiKeysQueryKey(serverId: string) {
  return ["api-keys", serverId] as const;
}

function ConnectRows({ busy, onConnect }: { busy: boolean; onConnect: (token: string) => void }) {
  const { t } = useTranslation();
  const token = useRef("");
  const handleChange = useCallback((text: string) => {
    token.current = text;
  }, []);
  const handlePress = useCallback(() => onConnect(token.current), [onConnect]);
  return (
    <>
      <SettingsInput
        label={t("apiKeys.token", { defaultValue: "Secrets Manager access token" })}
        hint={t("apiKeys.tokenHint", {
          defaultValue:
            "Needs the Bitwarden `bws` tool on this computer. Stored encrypted and never shown again.",
        })}
        secureTextEntry
        disabled={busy}
        onChangeText={handleChange}
      />
      <SettingsAction
        label={t("apiKeys.connectLabel", { defaultValue: "Connect Bitwarden Secrets Manager" })}
        actionLabel={t("apiKeys.connect", { defaultValue: "Connect" })}
        disabled={busy}
        onPress={handlePress}
      />
    </>
  );
}

function NewKeyRows({
  secret,
  busy,
  onSave,
}: {
  secret: Secret;
  busy: boolean;
  onSave: (key: ApiKeyDefinition) => void;
}) {
  const { t } = useTranslation();
  const name = useRef("");
  const origin = useRef("");
  const header = useRef("");
  const [readable, setReadable] = useState(false);
  const handleName = useCallback((text: string) => {
    name.current = text;
  }, []);
  const handleOrigin = useCallback((text: string) => {
    origin.current = text;
  }, []);
  const handleHeader = useCallback((text: string) => {
    header.current = text;
  }, []);
  const handleSave = useCallback(() => {
    const headerName = header.current.trim().toLowerCase();
    onSave({
      name: name.current.trim(),
      secretId: secret.id,
      origin: origin.current.trim().replace(/\/+$/, ""),
      auth: headerName ? { type: "header", header: headerName } : { type: "bearer" },
      readable,
    });
  }, [onSave, readable, secret.id]);
  return (
    <>
      <SettingsInput
        label={t("apiKeys.name", { defaultValue: "Name for {{secret}}", secret: secret.name })}
        hint={t("apiKeys.nameHint", { defaultValue: "What agents call it, e.g. openai." })}
        disabled={busy}
        onChangeText={handleName}
      />
      <SettingsInput
        label={t("apiKeys.origin", { defaultValue: "Only send it to" })}
        hint={t("apiKeys.originHint", { defaultValue: "e.g. https://api.openai.com" })}
        disabled={busy}
        onChangeText={handleOrigin}
      />
      <SettingsInput
        label={t("apiKeys.header", { defaultValue: "Header" })}
        hint={t("apiKeys.headerHint", {
          defaultValue: "Leave empty for a Bearer token, or enter e.g. x-api-key.",
        })}
        disabled={busy}
        onChangeText={handleHeader}
      />
      <SettingsSwitch
        label={t("apiKeys.readable", { defaultValue: "Let agents read replies" })}
        hint={t("apiKeys.readableHint", {
          defaultValue:
            "Off shares only the status code. Turn on only for an API that never returns your key.",
        })}
        value={readable}
        disabled={busy}
        onValueChange={setReadable}
      />
      <SettingsAction
        label={t("apiKeys.saveLabel", { defaultValue: "Add this key" })}
        actionLabel={t("apiKeys.save", { defaultValue: "Add" })}
        disabled={busy}
        onPress={handleSave}
      />
    </>
  );
}

function KeyRow({
  definition,
  busy,
  onRemove,
}: {
  definition: ApiKeyDefinition;
  busy: boolean;
  onRemove: (name: string) => void;
}) {
  const { t } = useTranslation();
  const handlePress = useCallback(() => onRemove(definition.name), [definition.name, onRemove]);
  return (
    <SettingsRow label={definition.name} hint={definition.origin}>
      <Button variant="outline" disabled={busy} onPress={handlePress}>
        {t("apiKeys.remove", { defaultValue: "Remove" })}
      </Button>
    </SettingsRow>
  );
}

function SecretRow({ secret, onPick }: { secret: Secret; onPick: (secret: Secret) => void }) {
  const { t } = useTranslation();
  const handlePress = useCallback(() => onPick(secret), [onPick, secret]);
  return (
    <SettingsRow label={secret.name}>
      <Button variant="ghost" onPress={handlePress}>
        {t("apiKeys.use", { defaultValue: "Use" })}
      </Button>
    </SettingsRow>
  );
}

/** Whether a secrets manager is connected and which keys it holds. Shared with the overview. */
export function useApiKeyStatus(serverId: string) {
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "apiKeys");
  const query = useFetchQuery({
    queryKey: apiKeysQueryKey(serverId),
    enabled: Boolean(visible && client && isConnected && supported),
    dataShape: "value",
    staleTimeMs: 10_000,
    queryFn: async () => {
      if (!client) throw new Error(t("workspace.terminal.hostDisconnected"));
      const { connected, keys } = await client.manageApiKeys({ action: "status" });
      return { connected, keys };
    },
  });
  return { supported, query };
}

/**
 * Settings > Passwords & Logins > API keys. The owner picks a Bitwarden Secrets Manager secret
 * and the one origin it may be sent to. Agents use it by name and never receive the value.
 */
export function ApiKeys({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const supported = useHostFeature(serverId, "apiKeys");
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secrets, setSecrets] = useState<Secret[] | null>(null);
  const [picked, setPicked] = useState<Secret | null>(null);

  const { query } = useApiKeyStatus(serverId);

  const run = useCallback(
    async (action: Action) => {
      if (!client) return;
      setBusy(true);
      setError(null);
      try {
        const result = await client.manageApiKeys(action);
        const { connected, keys } = result;
        queryClient.setQueryData(apiKeysQueryKey(serverId), { connected, keys });
        if (result.error) setError(result.error.message);
        else if (action.action === "list_secrets") setSecrets(result.secrets ?? []);
        else {
          setSecrets(null);
          setPicked(null);
        }
      } catch {
        setError(t("apiKeys.failed", { defaultValue: "The API key request failed. Try again." }));
      } finally {
        setBusy(false);
      }
    },
    [client, queryClient, serverId, t],
  );

  const handleConnect = useCallback(
    (token: string) => void run({ action: "connect", token }),
    [run],
  );
  const handleAdd = useCallback(() => void run({ action: "list_secrets" }), [run]);
  const handleSave = useCallback(
    (key: ApiKeyDefinition) => void run({ action: "save", key }),
    [run],
  );
  const handleRemove = useCallback((name: string) => void run({ action: "remove", name }), [run]);
  const handleDisconnect = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("apiKeys.disconnectTitle", { defaultValue: "Disconnect Secrets Manager?" }),
      message: t("apiKeys.disconnectMessage", {
        defaultValue: "The saved access token is deleted and agents cannot use these keys.",
      }),
      confirmLabel: t("apiKeys.disconnect", { defaultValue: "Disconnect" }),
      cancelLabel: t("common.actions.cancel"),
      destructive: true,
    });
    if (confirmed) await run({ action: "connect", token: "" });
  }, [run, t]);
  const handleDisconnectPress = useCallback(() => void handleDisconnect(), [handleDisconnect]);

  if (!supported) return null;
  const connected = query.data?.connected === true;
  const keys = query.data?.keys ?? [];

  return (
    <View testID="api-keys">
      <SettingsCard>
        <SettingsRow
          label={t("apiKeys.intro", {
            defaultValue:
              "Let agents call an API with your key without seeing it. Each key goes to one address only, and Amble asks you before every call.",
          })}
        />
        {connected ? null : <ConnectRows busy={busy} onConnect={handleConnect} />}
        {connected && !picked
          ? secrets?.map((secret) => (
              <SecretRow key={secret.id} secret={secret} onPick={setPicked} />
            ))
          : null}
        {connected && picked ? (
          <NewKeyRows key={picked.id} secret={picked} busy={busy} onSave={handleSave} />
        ) : null}
        {keys.map((definition) => (
          <KeyRow
            key={definition.name}
            definition={definition}
            busy={busy}
            onRemove={handleRemove}
          />
        ))}
        {connected ? (
          <>
            <SettingsAction
              label={t("apiKeys.addLabel", { defaultValue: "Add a key from your secrets" })}
              actionLabel={t("apiKeys.add", { defaultValue: "Choose secret" })}
              disabled={busy}
              onPress={handleAdd}
            />
            <SettingsAction
              label={t("apiKeys.disconnectLabel", { defaultValue: "Bitwarden Secrets Manager" })}
              actionLabel={t("apiKeys.disconnect", { defaultValue: "Disconnect" })}
              disabled={busy}
              onPress={handleDisconnectPress}
            />
          </>
        ) : null}
      </SettingsCard>
      {error ? (
        <Text accessibilityRole="alert" style={settingsSheetNote.note}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
