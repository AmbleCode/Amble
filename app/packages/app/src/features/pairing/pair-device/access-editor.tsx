// Changing what a paired Owner device may do. The computer checks and enforces every choice.
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { permissionItems } from "@/devices/permission-names";
import { FULL_ACCESS_PERMISSIONS, canChangeDevicePermissions } from "@/devices/scope-summary";
import { useSessionStore } from "@/stores/session-store";
import type { TFunction } from "i18next";
import { AccessDetails, type AccessItem, type DeviceFact } from "./access-details";

/** Saved beside the permissions rather than as one of them; this is only the cell's id. */
const CONNECTED_ACCOUNTS = "connected.accounts";

/** The "Use my connected accounts" cell, or nothing for a computer that does not report it. */
export function connectedAccountsItems(allowed: boolean | undefined, t: TFunction): AccessItem[] {
  return allowed === undefined
    ? []
    : [{ label: t("deviceList.connectedAccounts"), raw: CONNECTED_ACCOUNTS, allowed }];
}

export function EditableAccess({
  id,
  name,
  held,
  connectedAccounts,
  busy,
  save,
  facts,
}: {
  id: string;
  name: string;
  held: readonly string[];
  /** Undefined when the computer does not have this setting. */
  connectedAccounts?: boolean;
  busy: boolean;
  save: (
    principalId: string,
    permissions: string[],
    connectedAccounts?: boolean,
  ) => Promise<boolean>;
  facts: readonly DeviceFact[];
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<{
    permissions: string[];
    accounts: boolean | undefined;
  } | null>(null);
  const start = useCallback(() => {
    setDraft({
      permissions: FULL_ACCESS_PERMISSIONS.filter((item) => held.includes(item)),
      accounts: connectedAccounts,
    });
  }, [held, connectedAccounts]);
  const cancel = useCallback(() => setDraft(null), []);
  const onToggle = useCallback((raw: string) => {
    setDraft((current) => {
      if (!current) return current;
      if (raw === CONNECTED_ACCOUNTS) return { ...current, accounts: !current.accounts };

      const permissions = FULL_ACCESS_PERMISSIONS.filter((item) =>
        item === raw ? !current.permissions.includes(item) : current.permissions.includes(item),
      );
      const becomesLimited =
        current.permissions.length === FULL_ACCESS_PERMISSIONS.length &&
        permissions.length < FULL_ACCESS_PERMISSIONS.length;
      return {
        permissions,
        accounts: becomesLimited && current.accounts === true ? false : current.accounts,
      };
    });
  }, []);
  const submit = useCallback(() => {
    if (!draft?.permissions.length) return;
    void save(id, [...draft.permissions], draft.accounts).then((saved) => {
      if (saved) setDraft(null);
      return saved;
    });
  }, [draft, save, id]);
  const access = useMemo(
    () =>
      draft
        ? [
            ...permissionItems(draft.permissions, t).filter((item) => item.raw !== "app.share"),
            ...connectedAccountsItems(draft.accounts, t),
          ]
        : [...permissionItems(held, t), ...connectedAccountsItems(connectedAccounts, t)],
    [draft, connectedAccounts, held, t],
  );
  const editing = useMemo(
    () => (draft ? { disabled: busy, onToggle } : undefined),
    [draft, busy, onToggle],
  );
  const actions = useMemo(
    () =>
      draft ? (
        <View style={styles.actions}>
          <Button size="sm" disabled={busy || !draft.permissions.length} onPress={submit}>
            {t("deviceList.toggle.save")}
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} onPress={cancel}>
            {t("deviceList.sheet.cancel")}
          </Button>
        </View>
      ) : (
        <View style={styles.actions}>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onPress={start}
            accessibilityLabel={`${t("deviceList.editAccess")}: ${name}`}
          >
            {t("deviceList.editAccess")}
          </Button>
        </View>
      ),
    [draft, busy, name, t, start, cancel, submit],
  );
  return <AccessDetails access={access} facts={facts} editing={editing} actions={actions} />;
}

/** Undefined until both this app and the computer can change a device's permissions. */
export function useDevicePermissionSupport(
  serverId: string,
  owner: {
    setPermissions?(input: {
      principalId: string;
      permissions: string[];
      connectedAccounts?: boolean;
    }): Promise<unknown>;
  } | null,
) {
  const hostKnows = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.devicePermissions === true,
  );
  const save = useCallback(
    async (principalId: string, permissions: string[], connectedAccounts?: boolean) => {
      await owner?.setPermissions?.({
        principalId,
        permissions,
        ...(connectedAccounts === undefined ? {} : { connectedAccounts }),
      });
    },
    [owner],
  );
  const canChange = useSessionStore((state) =>
    canChangeDevicePermissions(state.sessions[serverId]?.serverInfo?.permissions),
  );
  return hostKnows && canChange && owner?.setPermissions ? save : undefined;
}

const styles = StyleSheet.create((theme) => ({
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[1],
  },
}));
