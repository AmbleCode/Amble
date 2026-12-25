import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { isWeb } from "@/constants/platform";
import type { Theme } from "@/styles/theme";

const ThemedChevronDown = withUnistyles(ChevronDown);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function ProductShareMenu({
  busy,
  onShare,
  onCopy,
}: {
  busy: boolean;
  onShare(): void;
  onCopy(): void;
}) {
  const { t } = useTranslation();
  return (
    <DropdownMenu compactMode={isWeb ? "popover" : "sheet"}>
      <DropdownMenuTrigger
        testID="product-share"
        accessibilityRole="button"
        accessibilityLabel={t("productHelp.share")}
        aria-haspopup="menu"
        disabled={busy}
        style={[styles.trigger, busy && styles.disabled]}
      >
        <Text style={styles.label}>{t("productHelp.share")}</Text>
        <ThemedChevronDown size={16} uniProps={mutedIcon} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sheetTitle={t("productHelp.share")}>
        <DropdownMenuItem testID="product-share-system" disabled={busy} onSelect={onShare}>
          {t("productHelp.shareLink")}
        </DropdownMenuItem>
        <DropdownMenuItem testID="product-copy" disabled={busy} onSelect={onCopy}>
          {t("productHelp.copyLink")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const styles = StyleSheet.create((theme) => ({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
    minHeight: CONTROL_HEIGHTS.md,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface1,
  },
  disabled: { opacity: 0.5 },
  label: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    flexShrink: 1,
  },
}));
