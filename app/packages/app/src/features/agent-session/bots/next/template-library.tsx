// New Bot's templates: a searchable list, and each template's page with what the Bot does, what it
// still needs and what to ask it. Adapted from OpenBot's template library and details
// (CopilotKit, MIT).
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Trash from "lucide-react-native/icons/trash";
import { useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useBotsStrings } from "../kit/strings";
import { Button } from "../kit/compat/heroui/button";
import {
  Icon,
  PressRow,
  Screen,
  ScrollScreen,
  SearchField,
  SheetTitle,
  Text,
} from "../kit/components";
import type { BotPreset } from "../bot-extras/model";
import { BOT_TEMPLATES, botTemplate, type BotTemplate } from "./bot-templates";
import { GradientBall } from "../pets/look/gradient-ball";
import { templateBallColors } from "./template-ball";

function TemplateRow({
  template,
  chosen,
  onPress,
}: {
  template: BotTemplate;
  chosen: boolean;
  onPress(): void;
}) {
  const { t } = useBotsStrings();
  return (
    <PressRow
      accessibilityRole="button"
      accessibilityLabel={`${t(template.templateName)}. ${t(template.summary)}`}
      accessibilityState={{ selected: chosen }}
      onPress={onPress}
      style={[styles.card, chosen && styles.cardChosen]}
      testID={`bot-template-${template.id}`}
    >
      <GradientBall colors={templateBallColors(template)} size={36} still />
      <View style={styles.cardText}>
        <Text variant="label" numberOfLines={1}>
          {t(template.templateName)}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={3}>
          {t(template.summary)}
        </Text>
      </View>
      <Icon icon={chosen ? Check : ChevronRight} size={16} color="foreground" />
    </PressRow>
  );
}

function Header({ title, onBack }: { title: string; onBack(): void }) {
  const { t } = useBotsStrings();
  return (
    <View style={styles.header}>
      <Button size="sm" variant="ghost" onPress={onBack} testID="bot-template-back">
        {t("Back")}
      </Button>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

function Part({ title, lines }: { title: string; lines: readonly string[] }) {
  return (
    <View style={styles.part}>
      <Text variant="label" accessibilityRole="header">
        {title}
      </Text>
      {lines.map((line) => (
        <Text key={line} variant="caption" tone="muted">
          {line}
        </Text>
      ))}
    </View>
  );
}

function TemplateDetails({
  template,
  onBack,
  onUse,
}: {
  template: BotTemplate;
  onBack(): void;
  onUse(template: BotTemplate): void;
}) {
  const { t } = useBotsStrings();
  return (
    <Screen>
      <SheetTitle title={t("New Bot")} />
      <ScrollScreen className="gap-5">
        <Header title={t(template.templateName)} onBack={onBack} />
        <View style={styles.part} testID="bot-template-details">
          <Part title={t("What it does")} lines={[t(template.summary)]} />
        </View>
        <Part title={t("What it needs")} lines={[t(template.needs)]} />
        <Part title={t("Try asking")} lines={template.examples.map((example) => t(example))} />
        <Button onPress={() => onUse(template)} testID="bot-template-use">
          {t("Use template")}
        </Button>
      </ScrollScreen>
    </Screen>
  );
}

/** A Bot the person saved as a starting point. */
function PresetRow({
  preset,
  onUse,
  onDelete,
}: {
  preset: BotPreset;
  onUse(preset: BotPreset): void;
  onDelete(presetId: string): void;
}) {
  const { t } = useBotsStrings();
  return (
    <View style={styles.presetRow}>
      <PressRow
        accessibilityRole="button"
        accessibilityLabel={preset.name}
        onPress={() => onUse(preset)}
        style={styles.presetUse}
        testID={`bot-preset-${preset.id}`}
      >
        <View style={styles.cardText}>
          <Text variant="label" numberOfLines={1}>
            {preset.name}
          </Text>
          {preset.identity || preset.instructions ? (
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {preset.identity || preset.instructions}
            </Text>
          ) : null}
        </View>
      </PressRow>
      <Button
        size="sm"
        variant="ghost"
        isIconOnly
        accessibilityLabel={t("Delete preset {{name}}", { name: preset.name })}
        onPress={() => onDelete(preset.id)}
        testID={`bot-preset-delete-${preset.id}`}
      >
        <Icon icon={Trash} size={16} color="foreground" />
      </Button>
    </View>
  );
}

export function TemplateLibrary({
  chosenId,
  onUse,
  onBlank,
  onBack,
  presets,
  onUsePreset,
  onDeletePreset,
}: {
  chosenId: string | null;
  presets: readonly BotPreset[];
  onUsePreset(preset: BotPreset): void;
  onDeletePreset(presetId: string): void;
  onUse(template: BotTemplate): void;
  onBlank(): void;
  onBack(): void;
}) {
  const { t } = useBotsStrings();
  const [query, setQuery] = useState("");
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = botTemplate(viewingId);
  if (viewing) {
    return <TemplateDetails template={viewing} onBack={() => setViewingId(null)} onUse={onUse} />;
  }
  const words = query.trim().toLocaleLowerCase();
  const shown = BOT_TEMPLATES.filter((template) =>
    `${t(template.templateName)} ${t(template.summary)}`.toLocaleLowerCase().includes(words),
  );
  const saved = presets.filter((preset) => preset.name.toLocaleLowerCase().includes(words));
  return (
    <Screen>
      <SheetTitle title={t("New Bot")} />
      <ScrollScreen className="gap-5">
        <Header title={t("Templates")} onBack={onBack} />
        <Text variant="caption" tone="muted">
          {t(
            "Pick a template to fill in the Bot's name, what it does and its instructions. You can change them before creating it.",
          )}
        </Text>
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="Search templates"
          testID="bot-template-search"
        />
        {saved.length ? (
          <View style={styles.part} testID="bot-preset-list">
            <Text variant="label" accessibilityRole="header">
              {t("Your presets")}
            </Text>
            {saved.map((preset) => (
              <PresetRow
                key={preset.id}
                preset={preset}
                onUse={onUsePreset}
                onDelete={onDeletePreset}
              />
            ))}
          </View>
        ) : null}
        {shown.length ? (
          <View style={styles.grid} testID="bot-template-list">
            {shown.map((template) => (
              <TemplateRow
                key={template.id}
                template={template}
                chosen={template.id === chosenId}
                onPress={() => setViewingId(template.id)}
              />
            ))}
          </View>
        ) : (
          <Text variant="caption" tone="muted">
            {t("No matches")}
          </Text>
        )}
        <Button variant="outline" onPress={onBlank} testID="bot-template-blank">
          {t("Start from scratch")}
        </Button>
      </ScrollScreen>
    </Screen>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  part: { gap: theme.spacing[1] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  card: {
    flexGrow: 1,
    flexBasis: 240,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  cardChosen: { borderColor: theme.colors.foregroundMuted },
  presetRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  presetUse: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  cardText: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
}));
