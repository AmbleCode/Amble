// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ReactElement } from "react";
import { withUnistyles } from "react-native-unistyles";
import { CliIcon } from "@/features/providers/cli-icons";
import type { Theme } from "@/styles/theme";

const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

const ThemedCliIcon = withUnistyles(CliIcon);

export function TerminalProfileIcon({
  iconKey,
  size = 14,
}: {
  iconKey: string | undefined;
  size?: number;
}): ReactElement {
  return <ThemedCliIcon iconKey={iconKey} size={size} uniProps={mutedColorMapping} />;
}
