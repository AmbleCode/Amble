import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useQueryClient } from "@tanstack/react-query";
import type { SettingsInputHandle } from "@getpaseo/plugin/client/ui";
import { useTranslation } from "react-i18next";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { SettingsAction, SettingsCard, SettingsInput, SettingsSwitch } from "@/components/settings";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";

type ManagerId = "1password" | "bitwarden";

interface ManagerEntry {
  id: ManagerId;
  detected: boolean;
  enabled: boolean;
  unlocked: boolean;
  version?: string;
  notAnswering?: boolean;
  signedOut?: boolean;
}

interface ManagerAction {
  action: "status" | "unlock" | "lock" | "set_enabled";
  manager?: ManagerId;
  masterPassword?: string;
  enabled?: boolean;
}

const TOOL: Record<ManagerId, { label: string; command: string }> = {
  "1password": { label: "1Password", command: "op" },
  bitwarden: { label: "Bitwarden", command: "bw" },
};

function managersQueryKey(serverId: string) {
  return ["password-managers", serverId] as const;
}

interface ManagerRowsProps {
  manager: ManagerEntry;
  busy: boolean;
  onAction: (action: ManagerAction) => Promise<boolean>;
}

function ManagerRows({ manager, busy, onAction }: ManagerRowsProps) {
  const { t } = useTranslation();
  const { label, command } = TOOL[manager.id];
  const password = useRef("");
  const input = useRef<SettingsInputHandle>(null);

  const handleEnabled = useCallback(
    (enabled: boolean) => void onAction({ action: "set_enabled", manager: manager.id, enabled }),
    [manager.id, onAction],
  );
  const handleChangeText = useCallback((text: string) => {
    password.current = text;
  }, []);
  const handleUnlock = useCallback(async () => {
    const masterPassword = password.current;
    // The master password is cleared from the field whether or not the unlock succeeds.
    password.current = "";
    input.current?.replaceText("");
    await onAction({
      action: "unlock",
      manager: manager.id,
      ...(masterPassword ? { masterPassword } : {}),
    });
  }, [manager.id, onAction]);
  const handleUnlockPress = useCallback(() => void handleUnlock(), [handleUnlock]);
  const handleLock = useCallback(
    () => void onAction({ action: "lock", manager: manager.id }),
    [manager.id, onAction],
  );

  let hint: string;
  if (!manager.detected) {
    hint = t("passwordManagers.notDetected", {
      defaultValue:
        "Not detected. Install the {{label}} command-line tool and sign in to it; Amble picks it up automatically.",
      label,
    });
  } else if (manager.signedOut) {
    hint = t("passwordManagers.signedOut", {
      defaultValue: "Signed out. Run `{{command}} login` on this computer, then unlock it here.",
      command,
    });
  } else if (manager.unlocked) {
    hint = t("passwordManagers.unlockedAsks", {
      defaultValue: "Unlocked. Amble asks you before each saved login is used.",
    });
  } else if (manager.notAnswering) {
    hint = t("passwordManagers.notAnswering", {
      defaultValue:
        "The {{label}} command-line tool is installed but did not answer. Reopen this page to check again.",
      label,
    });
  } else {
    hint = t("passwordManagers.lockedUseCard", {
      defaultValue: "Locked. Unlock it here, or sign in on the private card when an agent asks.",
    });
  }

  return (
    <>
      <SettingsSwitch
        label={label}
        hint={hint}
        value={manager.detected && manager.enabled}
        disabled={!manager.detected || busy}
        onValueChange={handleEnabled}
        testID={`password-manager-${manager.id}`}
      />
      {manager.detected && manager.enabled && !manager.unlocked && !manager.signedOut ? (
        <>
          <SettingsInput
            ref={input}
            label={t("passwordManagers.masterPassword", {
              defaultValue: "{{label}} master password",
              label,
            })}
            hint={
              manager.id === "1password"
                ? t("passwordManagers.onePasswordHint", {
                    defaultValue: "Leave empty to use the 1Password desktop app.",
                  })
                : t("passwordManagers.sessionHint", {
                    defaultValue:
                      "Used once to unlock {{command}}. Only a session token stays in memory.",
                    command,
                  })
            }
            secureTextEntry
            disabled={busy}
            onChangeText={handleChangeText}
          />
          <SettingsAction
            label={t("passwordManagers.unlockLabel", {
              defaultValue: "Unlock {{label}}",
              label,
            })}
            actionLabel={t("passwordManagers.unlock", { defaultValue: "Unlock" })}
            disabled={busy}
            onPress={handleUnlockPress}
          />
        </>
      ) : null}
      {manager.detected && manager.unlocked ? (
        <SettingsAction
          label={t("passwordManagers.lockLabel", { defaultValue: "Lock {{label}}", label })}
          actionLabel={t("passwordManagers.lock", { defaultValue: "Lock" })}
          disabled={busy}
          onPress={handleLock}
        />
      ) : null}
    </>
  );
}

/** The computer's password managers as it reports them. Shared with the Connected list. */
export function usePasswordManagerStatus(serverId: string, refetchInterval?: number) {
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "passwordManagers");
  const query = useFetchQuery({
    queryKey: managersQueryKey(serverId),
    enabled: Boolean(visible && client && isConnected && supported),
    dataShape: "value",
    staleTimeMs: 5_000,
    refetchInterval,
    queryFn: async () => {
      if (!client) throw new Error(t("workspace.terminal.hostDisconnected"));
      const result = await client.managePasswordManagers({ action: "status" });
      // A refused or failed read is not the same as having no password manager.
      if (result.error && result.managers.length === 0) throw new Error(result.error.message);
      return result.managers;
    },
  });
  return { client, supported, query };
}

/**
 * Connections > Password managers, shown in its sheet. Detected managers are on by default. The
 * master password goes to the host once and is not stored; the agent never sees a login.
 */
export function PasswordManagers({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { client, supported, query } = usePasswordManagerStatus(serverId);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (action: ManagerAction): Promise<boolean> => {
      if (!client) return false;
      setBusy(true);
      setError(null);
      try {
        const result = await client.managePasswordManagers(action);
        queryClient.setQueryData(managersQueryKey(serverId), result.managers);
        if (result.error) {
          setError(result.error.message);
          return false;
        }
        return true;
      } catch {
        setError(
          t("passwordManagers.failed", {
            defaultValue: "The password manager request failed. Try again.",
          }),
        );
        return false;
      } finally {
        setBusy(false);
      }
    },
    [client, queryClient, serverId, t],
  );

  if (!supported) return null;
  const managers = query.data ?? [];

  return (
    <View style={styles.stack} testID="password-managers">
      <Text style={styles.note}>
        {t("passwordManagers.introAsks", {
          defaultValue:
            "Installed password managers are picked up automatically. Unlock one here to let agents sign in with its saved logins. Amble asks you before each use; only a session token stays in memory, and the agent never sees your master password or any login.",
        })}
      </Text>
      {query.isError ? (
        <Text accessibilityRole="alert" style={styles.note}>
          {t("connectionLists.couldNotCheck")}
        </Text>
      ) : null}
      {managers.map((manager) => (
        <SettingsCard key={manager.id}>
          <ManagerRows manager={manager} busy={busy} onAction={run} />
        </SettingsCard>
      ))}
      {error ? (
        <Text accessibilityRole="alert" style={styles.note}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 18 },
}));
