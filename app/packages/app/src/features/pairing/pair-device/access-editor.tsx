// Changing what a paired Owner device may do. The computer checks and enforces every choice.
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { permissionItems } from "@/devices/permission-names";
import { FULL_ACCESS_PERMISSIONS, canChangeDevicePermissions } from "@/devices/scope-summary";
import { useAccessTemplates, type AccessTemplate } from "@/stores/access-templates-store";
import { useSessionStore } from "@/stores/session-store";
import { AccessTemplatePicker } from "./access-template-picker";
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
  onRevoke,
}: {
  /** Sits on the Edit access row so the device needs no row of its own below. */
  onRevoke?: () => void;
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
  const addTemplate = useAccessTemplates((state) => state.add);
  const applyTemplate = useCallback(
    (template: AccessTemplate) => {
      // Applying a template opens the draft, so the person reviews it before saving.
      setDraft((current) => ({
        permissions: FULL_ACCESS_PERMISSIONS.filter((item) => template.permissions.includes(item)),
        accounts:
          (current?.accounts ?? connectedAccounts) === undefined
            ? undefined
            : (template.connectedAccounts ?? current?.accounts ?? connectedAccounts),
      }));
    },
    [connectedAccounts],
  );
  const saveTemplate = useCallback(
    (templateName: string) => {
      const permissions = draft?.permissions ?? [...held];
      addTemplate({
        name: templateName,
        permissions,
        connectedAccounts: draft ? draft.accounts : connectedAccounts,
      });
    },
    [addTemplate, draft, held, connectedAccounts],
  );
  const onRevokePress = useCallback(() => onRevoke?.(), [onRevoke]);
  const revokeButton = useMemo(
    () =>
      onRevoke ? (
        <Button
          variant="ghost"
          size="sm"
          style={styles.revoke}
          textStyle={styles.revokeText}
          disabled={busy}
          onPress={onRevokePress}
          accessibilityLabel={t("deviceList.revokeName", { name })}
        >
          {t("deviceList.revoke")}
        </Button>
      ) : null,
    [onRevoke, busy, onRevokePress, t, name],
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
          <AccessTemplatePicker
            current={draft.permissions}
            disabled={busy}
            onApply={applyTemplate}
            onSaveCurrent={saveTemplate}
          />
          {revokeButton}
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
          <AccessTemplatePicker
            current={held}
            disabled={busy}
            onApply={applyTemplate}
            onSaveCurrent={saveTemplate}
          />
          {revokeButton}
        </View>
      ),
    [draft, busy, name, held, t, start, cancel, submit, applyTemplate, saveTemplate, revokeButton],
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
    alignItems: "center",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[1],
  },
  revoke: { marginStart: "auto" },
  revokeText: { color: theme.colors.destructive },
}));
