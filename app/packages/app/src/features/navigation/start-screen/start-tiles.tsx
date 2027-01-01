import { useCallback, useMemo, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import FolderOpen from "lucide-react-native/icons/folder-open";
import Inbox from "lucide-react-native/icons/inbox";
import Plug from "lucide-react-native/icons/plug";
import Smartphone from "lucide-react-native/icons/smartphone";
import { useIsCompactFormFactor } from "@/constants/layout";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useImportSession } from "@/hooks/use-import-session";

interface StartTilesProps {
  onAddProject: () => void;
  onSetupProviders: () => void;
  /** Null when this install has no computer of its own to pair a phone with. */
  onPairDevice: (() => void) | null;
}

/** The first things to do while there are no projects yet. */
export function StartTiles({ onAddProject, onSetupProviders, onPairDevice }: StartTilesProps) {
  const { t } = useTranslation();
  const importSession = useImportSession();
  const isCompact = useIsCompactFormFactor();
  const tilesStyle = useMemo(() => [styles.tiles, !isCompact && styles.tilesWide], [isCompact]);

  return (
    <View style={tilesStyle} testID="start-tiles">
      <Tile
        icon={AccentFolderOpen}
        title={t("openProject.tiles.addProject.title")}
        description={t("openProject.tiles.addProject.description")}
        onPress={onAddProject}
        testID="open-project-submit"
      />
      <Tile
        icon={MutedInbox}
        title={t("openProject.tiles.importSession.title")}
        description={t("openProject.tiles.importSession.description")}
        onPress={importSession.open}
        testID="open-project-import-session"
      />
      <Tile
        icon={MutedPlug}
        title={t("openProject.tiles.setupProviders.title")}
        description={t("openProject.tiles.setupProviders.description")}
        onPress={onSetupProviders}
        testID="open-project-setup-providers"
      />
      {onPairDevice ? (
        <Tile
          icon={MutedSmartphone}
          title={t("openProject.tiles.pairDevice.title")}
          description={t("openProject.tiles.pairDevice.description")}
          onPress={onPairDevice}
          testID="open-project-pair-device"
        />
      ) : null}
      {importSession.sheet}
    </View>
  );
}

const AccentFolderOpen = withUnistyles(FolderOpen, (theme) => ({ color: theme.colors.accent }));
const MutedInbox = withUnistyles(Inbox, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedPlug = withUnistyles(Plug, (theme) => ({ color: theme.colors.foregroundMuted }));
const MutedSmartphone = withUnistyles(Smartphone, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

interface TileProps {
  icon: ComponentType<{ size: number }>;
  title: string;
  description: string;
  onPress: () => void;
  testID: string;
}

function Tile({ icon: Icon, title, description, onPress, testID }: TileProps) {
  const isCompact = useIsCompactFormFactor();
  const tileStyle = useCallback(
    ({ hovered }: { pressed: boolean; hovered?: boolean }) => [
      styles.tile,
      isCompact ? styles.tileCompact : styles.tileWide,
      hovered && styles.tileHovered,
    ],
    [isCompact],
  );
  return (
    <PressHighlight
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
      style={tileStyle}
      highlightStyle={styles.tilePressed}
    >
      <Icon size={20} />
      <View style={styles.tileText}>
        <Text style={styles.tileTitle}>{title}</Text>
        <Text style={styles.tileDescription}>{description}</Text>
      </View>
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  tiles: {
    width: "100%",
    gap: theme.spacing[3],
  },
  tilesWide: {
    maxWidth: 452,
    alignSelf: "center",
    flexDirection: "row",
    flexWrap: "wrap",
  },
  tileCompact: {
    width: "100%",
    minHeight: 0,
  },
  tileWide: {
    width: 220,
    minHeight: 132,
  },
  tile: {
    padding: theme.spacing[4],
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
    gap: theme.spacing[3],
  },
  tileHovered: {
    backgroundColor: theme.colors.surface2,
    borderColor: theme.colors.borderAccent,
  },
  tilePressed: {
    backgroundColor: theme.colors.surface2,
  },
  tileText: {
    gap: theme.spacing[1],
  },
  tileTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  tileDescription: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 18,
  },
}));
