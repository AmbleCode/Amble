import { useCallback, useMemo, type ReactElement } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import CalendarCheck from "lucide-react-native/icons/calendar-check";
import Clock from "lucide-react-native/icons/clock";
import FlaskConical from "lucide-react-native/icons/flask-conical";
import GitPullRequest from "lucide-react-native/icons/git-pull-request";
import ListTodo from "lucide-react-native/icons/list-todo";
import Mail from "lucide-react-native/icons/mail";
import PackageSearch from "lucide-react-native/icons/package-search";
import FileText from "lucide-react-native/icons/file-text";
import Sun from "lucide-react-native/icons/sun";
import Sunrise from "lucide-react-native/icons/sunrise";
import Users from "lucide-react-native/icons/users";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  buildScheduleTemplateDraft,
  SCHEDULE_TEMPLATES,
  type ScheduleTemplate,
} from "@/schedules/schedule-templates";
import { formatCadence } from "@/utils/schedule-format";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import type { Theme } from "@/styles/theme";

// In the order of SCHEDULE_TEMPLATES.
const icons = [
  Sunrise,
  Mail,
  CalendarCheck,
  Users,
  Sun,
  ListTodo,
  GitPullRequest,
  PackageSearch,
  FileText,
  FlaskConical,
].map((Icon) => withUnistyles(Icon));
const ThemedClock = withUnistyles(Clock);
const mutedIcon = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
});

export function ScheduleTemplates({
  onSelect,
}: {
  onSelect: (template: ScheduleTemplate) => void;
}): ReactElement {
  return (
    <View style={styles.section} testID="schedule-templates">
      <View style={styles.heading}>
        <Text style={styles.title}>Start with a template</Text>
        <Text style={styles.description}>Choose a task, then make it yours</Text>
      </View>
      <View style={styles.grid}>
        {SCHEDULE_TEMPLATES.map((template, index) => (
          <ScheduleTemplateCard
            key={template.id}
            template={template}
            Icon={icons[index]!}
            onSelect={onSelect}
          />
        ))}
      </View>
    </View>
  );
}

function ScheduleTemplateCard({
  template,
  Icon,
  onSelect,
}: {
  template: ScheduleTemplate;
  Icon: (typeof icons)[number];
  onSelect: (template: ScheduleTemplate) => void;
}): ReactElement {
  const compact = useIsCompactFormFactor();
  const handleSelect = useCallback(() => onSelect(template), [onSelect, template]);
  const cadence = useMemo(
    () => buildScheduleTemplateDraft(template, getDeviceTimeZone()).cadence,
    [template],
  );
  return (
    <View style={[styles.cell, compact && styles.cellCompact]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Use ${template.name} template`}
        onPress={handleSelect}
        style={templateStyle}
        testID={`schedule-template-${template.id}`}
      >
        <View style={styles.icon}>
          <Icon uniProps={mutedIcon} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.name}>{template.name}</Text>
          <Text style={styles.description}>{template.description}</Text>
          <View style={styles.cadence}>
            <ThemedClock uniProps={mutedIcon} />
            <Text style={styles.cadenceLabel}>{formatCadence(cadence)}</Text>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

function templateStyle({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.template, (pressed || hovered) && styles.highlighted];
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[4], paddingTop: theme.spacing[6] },
  heading: { gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  description: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -theme.spacing[2] },
  cell: { width: "50%", padding: theme.spacing[2] },
  cellCompact: { width: "100%" },
  template: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
  },
  highlighted: { backgroundColor: theme.colors.interactionHighlight },
  icon: {
    width: theme.spacing[8],
    height: theme.spacing[8],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  cadence: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingTop: theme.spacing[1],
  },
  cadenceLabel: { flex: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
