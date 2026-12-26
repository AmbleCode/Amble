import { useCallback, useMemo, type ReactElement } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import SquareTerminal from "lucide-react-native/icons/square-terminal";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { TerminalProfileIcon } from "@/components/terminal-profile-icon";
import { getTerminalProfileIcon } from "@/features/providers/cli-icons";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { formatResolvedCommand, substitutePrompt } from "@getpaseo/protocol/terminal-profiles";
import type { TerminalProfile } from "@getpaseo/protocol/messages";
import {
  BLANK_TERMINAL_PROFILE_ID,
  isBlankTerminalTarget,
  resolveLaunchProfile,
  type LaunchTarget,
} from "./target";

const ThemedSquareTerminal = withUnistyles(SquareTerminal);
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const terminalIcon = <ThemedSquareTerminal size={ICON_SIZE.sm} uniProps={mutedColorMapping} />;

function ProfileMenuItem({
  profile,
  selected,
  disabled,
  onSelect,
}: {
  profile: TerminalProfile;
  selected: boolean;
  disabled: boolean;
  onSelect: (profileId: string) => void;
}): ReactElement {
  const select = useCallback(() => onSelect(profile.id), [onSelect, profile.id]);
  const leading = useMemo(
    () => <TerminalProfileIcon iconKey={getTerminalProfileIcon(profile)} />,
    [profile],
  );
  const command = useMemo(() => formatResolvedCommand(substitutePrompt(profile, "")), [profile]);
  return (
    <DropdownMenuItem
      testID={`new-workspace-launch-option-${profile.id}`}
      onSelect={select}
      selected={selected}
      disabled={disabled}
      leading={leading}
      labelNumberOfLines={2}
    >
      {profile.name} <Text style={styles.command}>{command}</Text>
    </DropdownMenuItem>
  );
}

/** The shared start selector's host-configured terminal section. Selection never starts a process. */
export function TerminalProfileOptions({
  target,
  profiles,
  active,
  disabled = false,
  onSelect,
  onManage,
}: {
  target: LaunchTarget;
  profiles: readonly TerminalProfile[];
  active: boolean;
  disabled?: boolean;
  onSelect: (profileId: string) => void;
  onManage: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const selectedProfile = resolveLaunchProfile(target, profiles);
  const selectBlank = useCallback(() => onSelect(BLANK_TERMINAL_PROFILE_ID), [onSelect]);
  return (
    <>
      <DropdownMenuLabel testID="new-workspace-terminal-section">
        {t("newWorkspace.intents.terminal")}
      </DropdownMenuLabel>
      <DropdownMenuItem
        testID="new-workspace-launch-option-blank"
        onSelect={selectBlank}
        selected={active && isBlankTerminalTarget(target)}
        disabled={disabled}
        leading={terminalIcon}
      >
        {t("newWorkspace.intents.terminal")}
      </DropdownMenuItem>
      {profiles.map((profile) => (
        <ProfileMenuItem
          key={profile.id}
          profile={profile}
          selected={active && selectedProfile?.id === profile.id}
          disabled={disabled}
          onSelect={onSelect}
        />
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        testID="new-workspace-launch-manage-profiles"
        onSelect={onManage}
        disabled={disabled}
        muted
      >
        {t("newWorkspace.launch.manageProfiles")}
      </DropdownMenuItem>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  command: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
}));
