import { useCallback, useMemo, useState, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useRouter } from "expo-router";
import FolderOpen from "lucide-react-native/icons/folder-open";
import Inbox from "lucide-react-native/icons/inbox";
import Plug from "lucide-react-native/icons/plug";
import Smartphone from "lucide-react-native/icons/smartphone";
import { AmbleLogo } from "@/features/navigation/branding/logo";
import { CommunityLinks } from "@/components/community-links";
import { useIsCompactFormFactor } from "@/constants/layout";
import { PressHighlight } from "@/components/ui/press-highlight";
import { PairDeviceModal } from "@/devices";
import { useImportSession } from "@/hooks/use-import-session";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import { useHostChooser } from "@/hosts/host-chooser";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

/** The first things to do on a computer with no projects yet. */
export function StartTiles() {
  const { t } = useTranslation();
  const router = useRouter();
  const openProjectPicker = useOpenAddProject();
  const importSession = useImportSession();
  const chooseHost = useHostChooser();
  const localServerId = useLocalDaemonServerId();
  const [isPairDeviceOpen, setIsPairDeviceOpen] = useState(false);
  const isCompact = useIsCompactFormFactor();
  const contentStyle = useMemo(
    () => [styles.content, isCompact ? styles.contentCompact : styles.contentWide],
    [isCompact],
  );
  const tilesStyle = useMemo(
    () => [styles.tiles, isCompact ? styles.tilesCompact : styles.tilesWide],
    [isCompact],
  );

  const handleAddProject = useCallback(() => {
    openProjectPicker();
  }, [openProjectPicker]);
  const handleSetupProviders = useCallback(() => {
    chooseHost({
      title: "Choose a computer",
      onChooseHost: (serverId) => {
        router.push(buildSettingsHostSectionRoute(serverId, "ai"));
      },
    });
  }, [chooseHost, router]);
  const handleOpenPairDevice = useCallback(() => setIsPairDeviceOpen(true), []);
  const handleClosePairDevice = useCallback(() => setIsPairDeviceOpen(false), []);

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} testID="start-tiles">
      <View style={contentStyle}>
        <AmbleLogo size={52} />
        <View style={tilesStyle}>
          <Tile
            icon={AccentFolderOpen}
            title={t("openProject.tiles.addProject.title")}
            description={t("openProject.tiles.addProject.description")}
            onPress={handleAddProject}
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
            onPress={handleSetupProviders}
            testID="open-project-setup-providers"
          />
          {localServerId ? (
            <Tile
              icon={MutedSmartphone}
              title={t("openProject.tiles.pairDevice.title")}
              description={t("openProject.tiles.pairDevice.description")}
              onPress={handleOpenPairDevice}
              testID="open-project-pair-device"
            />
          ) : null}
        </View>
      </View>
      <View style={styles.community}>
        <CommunityLinks />
      </View>
      <PairDeviceModal
        serverId={localServerId ?? ""}
        visible={isPairDeviceOpen}
        onClose={handleClosePairDevice}
        testID="open-project-pair-device-modal"
      />
      {importSession.sheet}
    </ScrollView>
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
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    flexGrow: 1,
    flexShrink: 0,
    alignItems: "center",
    padding: theme.spacing[6],
  },
  contentCompact: {
    justifyContent: "flex-start",
    paddingTop: theme.spacing[12],
  },
  contentWide: {
    justifyContent: "center",
    paddingTop: theme.spacing[6],
  },
  tiles: {
    width: "100%",
    maxWidth: 452,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[3],
  },
  tilesCompact: {
    marginTop: theme.spacing[8],
  },
  tilesWide: {
    marginTop: theme.spacing[12],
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
  community: {
    alignItems: "center",
    paddingBottom: theme.spacing[6],
  },
}));
