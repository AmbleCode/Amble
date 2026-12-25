import { useCallback, useMemo, useState } from "react";
import { Image, View } from "react-native";
import AppWindow from "lucide-react-native/icons/app-window";
import FolderOpen from "lucide-react-native/icons/folder-open";
import SquareTerminal from "lucide-react-native/icons/square-terminal";
import { withUnistyles } from "react-native-unistyles";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { remoteAppStyles } from "./styles";

const MutedAppWindow = withUnistyles(AppWindow, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const MutedFolderOpen = withUnistyles(FolderOpen, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const MutedTerminal = withUnistyles(SquareTerminal, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

/** Host-extracted PNG with a visible fallback for missing or unreadable icons. */
export function StreamAppIcon({
  source,
}: {
  source: Pick<StreamSource, "kind" | "title" | "iconPngDataUrl">;
}) {
  const [failedIcon, setFailedIcon] = useState<string | null>(null);
  let Icon = MutedAppWindow;
  if (source.kind === "unity-project") Icon = MutedFolderOpen;
  if (source.kind === "command") Icon = MutedTerminal;
  const iconUri = source.iconPngDataUrl;
  const iconSource = useMemo(() => ({ uri: iconUri }), [iconUri]);
  const onIconError = useCallback(() => setFailedIcon(iconUri ?? null), [iconUri]);
  const validIcon =
    iconUri &&
    iconUri.length <= 32_768 &&
    /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(iconUri) &&
    failedIcon !== iconUri;
  return (
    <View
      style={remoteAppStyles.quickAccessIcon}
      accessibilityRole={validIcon ? undefined : "image"}
      accessibilityLabel={validIcon ? undefined : `${source.title} default app icon`}
    >
      {validIcon ? (
        <Image
          source={iconSource}
          style={remoteAppStyles.quickAccessIconImage}
          accessibilityLabel={`${source.title} app icon`}
          onError={onIconError}
        />
      ) : (
        <Icon size={20} />
      )}
    </View>
  );
}
