import { useCallback, useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Palette, Shuffle } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  useDropdownMenuClose,
} from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { DotMascot } from "./mascot";
import { MASCOT_CHOICES } from "./mascot-characters";
import { PetGallery, useBotLook } from "@/features/agent-session/bots/pets";
import { isWeb } from "@/constants/platform";

const MENU_HEIGHT = 460;
const MENU_WIDTH = 300;
const SELECTED = { selected: true };
const UNSELECTED = { selected: false };

function IconTile({
  id,
  label,
  selected,
  choose,
  children,
}: {
  /** The character id, or null for the automatic choice. */
  id: string | null;
  label: string;
  selected: boolean;
  choose(id: string | undefined): void;
  children: ReactNode;
}) {
  const close = useDropdownMenuClose();
  const press = useCallback(() => {
    choose(id ?? undefined);
    close();
  }, [choose, close, id]);
  const style = useMemo(() => [styles.tile, selected && styles.tileSelected], [selected]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected ? SELECTED : UNSELECTED}
      onPress={press}
      style={style}
      testID={id ? `song-icon-${id}` : "song-icon-automatic"}
    >
      {children}
    </PressHighlight>
  );
}

/**
 * The Bot look and pet picker (it replaces the old icon picker, with the same choices: Automatic,
 * the default characters, catalog pets and imported pets). The Bot's picture sits beside a palette
 * button that opens a scrollable grid (attached to it on a wide screen, a bottom sheet on a compact
 * one); choosing saves for this Bot straight away. The first tile returns to the automatic icon.
 * The preview always draws the pet look, so a choice is visible even while the global look is Orb;
 * a note says so.
 */
export function BotLookPicker({
  dotId,
  choice,
  onChange,
}: {
  dotId: string;
  choice: string | undefined;
  onChange(choice: string | undefined): void;
}) {
  const { t } = useTranslation();
  const orbLook = useBotLook().id === "orb";
  return (
    <View style={styles.outer}>
      <View style={styles.root} testID="song-icon-picker">
        <DotMascot identity={dotId} choice={choice} look="pet" />
        {/* A phone has no room for the anchored popover: it ran under the status bar and did not
            scroll. The sheet stays below it and scrolls. */}
        <DropdownMenu compactMode="sheet">
          <DropdownMenuTrigger
            accessibilityRole="button"
            accessibilityLabel={t("Change icon")}
            style={styles.trigger}
            testID="song-icon-picker-toggle"
          >
            <Palette size={16} color={styles.paletteColor.color} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="bottom"
            align="center"
            width={MENU_WIDTH}
            maxHeight={MENU_HEIGHT}
            scrollable
            sheetTitle={t("Change icon")}
            testID="song-icon-choices"
          >
            <View style={styles.grid}>
              <IconTile id={null} label={t("Automatic")} selected={!choice} choose={onChange}>
                <Shuffle size={20} color={styles.paletteColor.color} />
              </IconTile>
              {MASCOT_CHOICES.map((entry) => (
                <IconTile
                  key={entry.id}
                  id={entry.id}
                  label={t("Use this icon")}
                  selected={choice === entry.id}
                  choose={onChange}
                >
                  <DotMascot identity="" choice={entry.id} size={40} look="pet" />
                </IconTile>
              ))}
            </View>
            {isWeb ? <PetGallery choice={choice} onChoose={onChange} /> : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
      {orbLook ? (
        <Text style={styles.note} testID="song-icon-orb-note">
          {t("botsPets.look.pickerNote", {
            defaultValue:
              "Bots show as orbs on this device. This pet appears when the look is set to Pet in Bots settings.",
          })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  outer: { gap: theme.spacing[1], alignItems: "center" },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  root: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[2],
  },
  trigger: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  paletteColor: { color: theme.colors.foregroundMuted },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: theme.spacing[1],
    padding: theme.spacing[2],
  },
  tile: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    borderWidth: 2,
    borderColor: "transparent",
  },
  tileSelected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 },
}));
