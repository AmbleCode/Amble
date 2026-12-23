import Check from "lucide-react-native/icons/check";
import Square from "lucide-react-native/icons/square";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/utils/confirm-dialog";
import { formatTeamInviteExpiry } from "@/features/mobile-viewer/client-preview/team-invitation";

export interface TeamDrawerTeam {
  id: string;
  label: string;
  expiresAt: number;
}

export interface TeamDrawerMember {
  id: string;
  label: string;
  app: string;
}

export interface TeamDrawerBan {
  publicKey: string;
  label: string;
  scope: "team" | "host";
  teamId?: string;
}

interface TeamDrawerProps {
  team: TeamDrawerTeam | null;
  members: TeamDrawerMember[];
  bans: TeamDrawerBan[];
  busy: boolean;
  onClose: () => void;
  onKick: (teamId: string, deviceIds: string[]) => Promise<void>;
  onBan: (teamId: string, deviceIds: string[]) => Promise<void>;
  onUnban: (ban: TeamDrawerBan) => Promise<void>;
  onDelete: (teamId: string) => Promise<void>;
}

export function TeamDrawer({
  team,
  members,
  bans,
  busy,
  onClose,
  onKick,
  onBan,
  onUnban,
  onDelete,
}: TeamDrawerProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    setSelected([]);
    setMessage("");
  }, [team?.id]);
  const toggle = useCallback((id: string) => {
    setSelected((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
  }, []);
  const header = useMemo(
    () => ({
      title: team?.label ?? t("deviceList.teamDrawer.title"),
      subtitle: team ? (
        <Text style={styles.hint}>{formatTeamInviteExpiry(team.expiresAt)}</Text>
      ) : undefined,
    }),
    [team, t],
  );
  const kickSelected = useCallback(async () => {
    if (!team || !selected.length || busy) return;
    const confirmed = await confirmDialog({
      title: t(
        selected.length === 1
          ? "deviceList.teamDrawer.kickTitleOne"
          : "deviceList.teamDrawer.kickTitleMany",
        { count: selected.length },
      ),
      message: t("deviceList.teamDrawer.kickMessage"),
      confirmLabel: t("deviceList.teamDrawer.kickConfirm"),
    });
    if (!confirmed) return;
    try {
      await onKick(team.id, selected);
      setSelected([]);
    } catch (error) {
      console.warn("[pair-device] PAIR_DEVICE_FAILED: kick team member", error);
      setMessage(t("deviceList.teamDrawer.kickFailed"));
    }
  }, [team, selected, busy, onKick, t]);
  const banSelected = useCallback(async () => {
    if (!team || !selected.length || busy) return;
    const confirmed = await confirmDialog({
      title: t(
        selected.length === 1
          ? "deviceList.teamDrawer.banTitleOne"
          : "deviceList.teamDrawer.banTitleMany",
        { count: selected.length },
      ),
      message: t("deviceList.teamDrawer.banMessage"),
      confirmLabel: t("deviceList.teamDrawer.banConfirm"),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await onBan(team.id, selected);
      setSelected([]);
    } catch (error) {
      console.warn("[pair-device] PAIR_DEVICE_FAILED: ban team member", error);
      setMessage(t("deviceList.teamDrawer.banFailed"));
    }
  }, [team, selected, busy, onBan, t]);
  const pressKick = useCallback(() => {
    void kickSelected();
  }, [kickSelected]);
  const pressBan = useCallback(() => {
    void banSelected();
  }, [banSelected]);
  const unban = useCallback(
    async (ban: TeamDrawerBan) => {
      if (!team || busy) return;
      try {
        await onUnban(ban);
      } catch (error) {
        console.warn("[pair-device] PAIR_DEVICE_FAILED: unban team member", error);
        setMessage(t("deviceList.teamDrawer.unbanFailed"));
      }
    },
    [team, busy, onUnban, t],
  );
  const unbanOne = useCallback(
    (ban: TeamDrawerBan) => {
      void unban(ban);
    },
    [unban],
  );
  const deleteCurrent = useCallback(async () => {
    if (!team || busy) return;
    const confirmed = await confirmDialog({
      title: t("deviceList.teamDrawer.deleteTitle", { name: team.label }),
      message: t("deviceList.teamDrawer.deleteMessage"),
      confirmLabel: t("deviceList.teamDrawer.deleteConfirm"),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await onDelete(team.id);
    } catch (error) {
      console.warn("[pair-device] PAIR_DEVICE_FAILED: delete team", error);
      setMessage(t("deviceList.teamDrawer.deleteFailed"));
    }
  }, [team, busy, onDelete, t]);
  const pressDelete = useCallback(() => {
    void deleteCurrent();
  }, [deleteCurrent]);
  return (
    <AdaptiveModalSheet
      header={header}
      visible={!!team}
      onClose={onClose}
      testID="pair-device-team-drawer"
    >
      <ScrollView style={styles.scroll} contentContainerStyle={styles.stack}>
        <Text style={styles.text}>
          {t(
            members.length === 1
              ? "deviceList.teamDrawer.memberDeviceOne"
              : "deviceList.teamDrawer.memberDeviceMany",
            { count: members.length },
          )}
        </Text>
        {members.map((member) => (
          <TeamMemberRow
            key={member.id}
            member={member}
            checked={selected.includes(member.id)}
            busy={busy}
            onToggle={toggle}
          />
        ))}
        {members.length === 0 ? (
          <Text style={styles.hint}>{t("deviceList.teamDrawer.noMembers")}</Text>
        ) : null}
        <View style={styles.actions}>
          <Button
            testID="pair-device-team-kick"
            variant="outline"
            size="sm"
            disabled={busy || !selected.length}
            onPress={pressKick}
          >
            {t("deviceList.teamDrawer.kickSelected")}
          </Button>
          <Button
            testID="pair-device-team-ban"
            variant="outline"
            size="sm"
            disabled={busy || !selected.length}
            onPress={pressBan}
          >
            {t("deviceList.teamDrawer.banSelected")}
          </Button>
        </View>
        <View style={styles.group}>
          <Button testID="pair-device-team-promote-disabled" variant="outline" size="sm" disabled>
            {t("deviceList.teamDrawer.promote")}
          </Button>
          <Text style={styles.hint}>{t("deviceList.teamDrawer.promoteHint")}</Text>
        </View>
        <View style={styles.group}>
          <Text style={styles.text}>{t("deviceList.teamDrawer.bannedTitle")}</Text>
          <Text style={styles.hint}>{t("deviceList.teamDrawer.bannedHint")}</Text>
          {bans.map((ban) => (
            <TeamBanRow
              key={`${ban.scope}:${ban.teamId ?? ""}:${ban.publicKey}`}
              ban={ban}
              busy={busy}
              onUnban={unbanOne}
            />
          ))}
          {bans.length === 0 ? (
            <Text style={styles.hint}>{t("deviceList.teamDrawer.noBans")}</Text>
          ) : null}
        </View>
        {message ? (
          <Text style={styles.hint} accessibilityLiveRegion="polite">
            {message}
          </Text>
        ) : null}
        <Button variant="outline" disabled={busy} onPress={onClose}>
          {t("deviceList.done")}
        </Button>
        <Button
          testID="pair-device-team-delete"
          variant="outline"
          size="sm"
          disabled={busy}
          onPress={pressDelete}
        >
          {t("deviceList.teamDrawer.deleteConfirm")}
        </Button>
      </ScrollView>
    </AdaptiveModalSheet>
  );
}

function TeamMemberRow({
  member,
  checked,
  busy,
  onToggle,
}: {
  member: TeamDrawerMember;
  checked: boolean;
  busy: boolean;
  onToggle: (id: string) => void;
}) {
  const state = useMemo(() => ({ checked, disabled: busy }), [checked, busy]);
  const press = useCallback(() => onToggle(member.id), [onToggle, member.id]);
  return (
    <Pressable
      testID={`team-member-select-${member.id}`}
      accessibilityRole="checkbox"
      accessibilityLabel={`${member.label} · ${member.app}`}
      accessibilityState={state}
      aria-checked={checked}
      disabled={busy}
      onPress={press}
      style={styles.checkbox}
    >
      {checked ? (
        <Check size={20} color={styles.text.color} />
      ) : (
        <Square size={20} color={styles.text.color} />
      )}
      <View style={styles.memberLabel}>
        <Text style={styles.label}>{member.label}</Text>
        <Text style={styles.hint}>{member.app}</Text>
      </View>
    </Pressable>
  );
}

function TeamBanRow({
  ban,
  busy,
  onUnban,
}: {
  ban: TeamDrawerBan;
  busy: boolean;
  onUnban: (ban: TeamDrawerBan) => void;
}) {
  const { t } = useTranslation();
  const unban = useCallback(() => onUnban(ban), [onUnban, ban]);
  return (
    <View style={styles.banRow}>
      <View style={styles.memberLabel}>
        <Text style={styles.label}>{ban.label}</Text>
        <Text style={styles.hint}>
          {t(
            ban.scope === "host"
              ? "deviceList.teamDrawer.hostBan"
              : "deviceList.teamDrawer.teamBan",
          )}
        </Text>
      </View>
      <Button
        testID={`pair-device-team-unban-${ban.publicKey}`}
        variant="outline"
        size="sm"
        disabled={busy}
        onPress={unban}
      >
        {t("deviceList.teamDrawer.unban")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  scroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[3], alignItems: "center" },
  checkbox: {
    flexDirection: "row",
    gap: theme.spacing[3],
    alignItems: "center",
    flexShrink: 1,
    flexGrow: 1,
    minWidth: 0,
    minHeight: 44,
  },
  memberLabel: { flex: 1, minWidth: 0 },
  banRow: { flexDirection: "row", gap: theme.spacing[3], alignItems: "center", minHeight: 44 },
  label: { color: theme.colors.foreground, flex: 1, minWidth: 0 },
  text: { color: theme.colors.foreground },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, lineHeight: 21 },
  group: {
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
  },
}));
