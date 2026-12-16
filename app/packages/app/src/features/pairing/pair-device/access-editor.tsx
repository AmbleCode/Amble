// Changing what a paired Owner device may do. The computer checks and enforces every choice.
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { permissionItems } from "@/devices/permission-names";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { useSessionStore } from "@/stores/session-store";
import { AccessDetails, type DeviceFact } from "./access-details";

export function EditableAccess({
  id,
  name,
  held,
  busy,
  save,
  facts,
}: {
  id: string;
  name: string;
  held: readonly string[];
  busy: boolean;
  save: (principalId: string, permissions: string[]) => Promise<boolean>;
  facts: readonly DeviceFact[];
}) {
  const { t } = useTranslation();
  /** The ticks being edited; null while the grid is only being read. */
  const [draft, setDraft] = useState<readonly string[] | null>(null);
  const start = useCallback(
    () => setDraft(FULL_ACCESS_PERMISSIONS.filter((item) => held.includes(item))),
    [held],
  );
  const cancel = useCallback(() => setDraft(null), []);
  const onToggle = useCallback(
    (raw: string) =>
      setDraft(
        (current) =>
          current &&
          FULL_ACCESS_PERMISSIONS.filter((item) =>
            item === raw ? !current.includes(item) : current.includes(item),
          ),
      ),
    [],
  );
  const submit = useCallback(() => {
    if (!draft?.length) return;
    void save(id, [...draft]).then((saved) => {
      if (saved) setDraft(null);
      return saved;
    });
  }, [draft, save, id]);
  const access = useMemo(
    () =>
      draft
        ? permissionItems(draft, t).filter((item) => item.raw !== "app.share")
        : permissionItems(held, t),
    [draft, held, t],
  );
  const editing = useMemo(
    () => (draft ? { disabled: busy, onToggle } : undefined),
    [draft, busy, onToggle],
  );
  const actions = useMemo(
    () =>
      draft ? (
        <View style={styles.actions}>
          <Button size="sm" disabled={busy || !draft.length} onPress={submit}>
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
    setPermissions?(input: { principalId: string; permissions: string[] }): Promise<unknown>;
  } | null,
) {
  const hostKnows = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.devicePermissions === true,
  );
  const save = useCallback(
    async (principalId: string, permissions: string[]) => {
      await owner?.setPermissions?.({ principalId, permissions });
    },
    [owner],
  );
  return hostKnows && owner?.setPermissions ? save : undefined;
}

const styles = StyleSheet.create((theme) => ({
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[1],
  },
}));
