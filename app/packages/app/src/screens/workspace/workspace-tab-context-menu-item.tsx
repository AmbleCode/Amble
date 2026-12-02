// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMemo } from "react";
import { Text } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  Archive,
  Copy,
  RotateCw,
  ArrowLeftToLine,
  ArrowRightToLine,
  CopyX,
  Pencil,
  Power,
  ExternalLink,
  VolumeX,
  Volume2,
  X,
} from "lucide-react-native";
import { ContextMenuItem } from "@/components/ui/context-menu";
import type { WorkspaceTabMenuEntry } from "./workspace-tab-menu";
import type { Theme } from "@/styles/theme";
const ThemedCopy = withUnistyles(Copy);

const ThemedRotateCw = withUnistyles(RotateCw);
const ThemedArrowLeftToLine = withUnistyles(ArrowLeftToLine);
const ThemedArrowRightToLine = withUnistyles(ArrowRightToLine);
const ThemedCopyX = withUnistyles(CopyX);
const ThemedArchive = withUnistyles(Archive);
const ThemedPencil = withUnistyles(Pencil);
const ThemedPower = withUnistyles(Power);
const ThemedExternalLink = withUnistyles(ExternalLink);
const ThemedVolumeX = withUnistyles(VolumeX);
const ThemedVolume2 = withUnistyles(Volume2);
const ThemedX = withUnistyles(X);
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function TabContextMenuItem({
  entry,
}: {
  entry: Extract<WorkspaceTabMenuEntry, { kind: "item" }>;
}) {
  const leading = useMemo(() => {
    switch (entry.icon) {
      case "archive":
        return <ThemedArchive size={16} uniProps={mutedColorMapping} />;
      case "copy":
        return <ThemedCopy size={16} uniProps={mutedColorMapping} />;
      case "rotate-cw":
        return <ThemedRotateCw size={16} uniProps={mutedColorMapping} />;
      case "arrow-left-to-line":
        return <ThemedArrowLeftToLine size={16} uniProps={mutedColorMapping} />;
      case "arrow-right-to-line":
        return <ThemedArrowRightToLine size={16} uniProps={mutedColorMapping} />;
      case "copy-x":
        return <ThemedCopyX size={16} uniProps={mutedColorMapping} />;
      case "power":
        return <ThemedPower size={16} uniProps={mutedColorMapping} />;
      case "pencil":
        return <ThemedPencil size={16} uniProps={mutedColorMapping} />;
      case "external-link":
        return <ThemedExternalLink size={16} uniProps={mutedColorMapping} />;
      case "volume-x":
        return <ThemedVolumeX size={16} uniProps={mutedColorMapping} />;
      case "volume-2":
        return <ThemedVolume2 size={16} uniProps={mutedColorMapping} />;
      case "x":
        return <ThemedX size={16} uniProps={mutedColorMapping} />;
      default:
        return undefined;
    }
  }, [entry.icon]);
  const trailing = useMemo(
    () => (entry.hint ? <Text style={styles.menuItemHint}>{entry.hint}</Text> : undefined),
    [entry.hint],
  );
  return (
    <ContextMenuItem
      testID={entry.testID}
      disabled={entry.disabled}
      destructive={entry.destructive}
      onSelect={entry.onSelect}
      tooltip={entry.tooltip}
      leading={leading}
      trailing={trailing}
    >
      {entry.label}
    </ContextMenuItem>
  );
}

const styles = StyleSheet.create((theme) => ({
  menuItemHint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
}));
