import { Button } from "@/components/ui/button";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { isNative } from "@/constants/platform";
import { useTranslation } from "react-i18next";

export function LayoutZoomControls({
  scale,
  onOut,
  onFit,
  onIn,
  disabled = false,
  inline = false,
}: {
  scale?: number;
  disabled?: boolean;
  /** Sits inside a bar that already draws its own border. */
  inline?: boolean;
  onOut: () => void;
  onFit: () => void;
  onIn: () => void;
}) {
  const { t } = useTranslation();
  const size = isNative ? "md" : "sm";
  return (
    <View style={inline ? styles.inline : styles.controls}>
      <Button
        variant="ghost"
        size={size}
        accessibilityLabel={t("office.zoom.out", { defaultValue: "Zoom out document" })}
        onPress={onOut}
        disabled={disabled}
      >
        −
      </Button>
      <Button variant="ghost" size={size} onPress={onFit} disabled={disabled}>
        {t("office.zoom.fit", { defaultValue: "Fit width" })}
        {scale === undefined ? "" : ` · ${Math.round(scale * 100)}%`}
      </Button>
      <Button
        variant="ghost"
        size={size}
        accessibilityLabel={t("office.zoom.in", { defaultValue: "Zoom in document" })}
        onPress={onIn}
        disabled={disabled}
      >
        +
      </Button>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  inline: { flexDirection: "row", alignItems: "center", marginLeft: "auto" },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
}));
