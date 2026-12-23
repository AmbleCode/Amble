import type { ReactNode } from "react";
import { Text, View } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Glyph, PanelRow } from "./parts";
import { styles } from "./styles";

export interface SectionProps {
  id: string;
  title: string;
  /** Short state shown beside the title while the section is collapsed. */
  summary?: string;
  open: boolean;
  onToggle: () => void;
  compact: boolean;
  first?: boolean;
  children: ReactNode;
}

/**
 * A collapsible section. The open state lives in the panel, not here, so collapsing a section
 * unmounts its body without losing the user's disclosure choices inside it.
 */
export function Section({
  id,
  title,
  summary,
  open,
  onToggle,
  compact,
  first = false,
  children,
}: SectionProps) {
  const label = summary && !open ? `${title}: ${summary}` : title;
  return (
    <View
      style={first ? undefined : styles.sectionBorder}
      role="region"
      aria-label={title}
      testID={`bot-panel-section-${id}`}
    >
      <PanelRow
        onPress={onToggle}
        accessibilityLabel={label}
        compact={compact}
        expanded={open}
        testID={`bot-panel-section-${id}-toggle`}
        frame="section"
      >
        <Text style={styles.sectionTitle} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {!open && summary ? (
          <Text style={styles.sectionSummary} numberOfLines={1} ellipsizeMode="tail">
            {summary}
          </Text>
        ) : null}
        <Glyph icon={open ? ChevronDown : ChevronRight} />
      </PanelRow>
      {open ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}
