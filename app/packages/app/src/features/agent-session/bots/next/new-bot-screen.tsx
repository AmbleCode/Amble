// New Bot in Amble's new layout: the shared form's look, name, what it does, instructions and
// computer, with Amble's Bot templates to fill in the starting fields. A template grants nothing;
// it only writes the same fields the person can edit before Create.
import { Check } from "lucide-react-native";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useBotsStrings } from "../kit/strings";
import { Button } from "../kit/compat/heroui/button";
import { Input } from "../kit/compat/heroui/input";
import { Label } from "../kit/compat/heroui/label";
import { TextArea } from "../kit/compat/heroui/text-area";
import { TextField } from "../kit/compat/heroui/text-field";
import { router } from "../kit/compat/expo-router";
import {
  BotLookField,
  Icon,
  Notice,
  PressRow,
  Rows,
  Screen,
  ScrollScreen,
  SheetTitle,
  Text,
  useNewBotComputer,
} from "../kit/components";
import { createBot } from "../seams/api/bots";
import { ORGANIZATION_ID } from "../seams/principal";
import {
  applyBotTemplate,
  BOT_TEMPLATES,
  botTemplate,
  clearBotTemplate,
  type BotTemplate,
} from "./bot-templates";
import { withGuidedStart } from "./guided-start";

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
  const label = `${t(template.templateName)}. ${t(template.summary)}`;
  return (
    <PressRow
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: chosen }}
      onPress={onPress}
      style={styles.templateRow}
      testID={`bot-template-${template.id}`}
    >
      <View style={styles.templateText}>
        <Text variant="label">{t(template.templateName)}</Text>
        <Text variant="caption" tone="muted">
          {t(template.summary)}
        </Text>
      </View>
      {chosen ? <Icon icon={Check} size={16} color="foreground" /> : null}
    </PressRow>
  );
}

export default function NewBotScreen() {
  const { t } = useBotsStrings();
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [mascot, setMascot] = useState<string | undefined>();
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [guided, setGuided] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const computer = useNewBotComputer();
  const selected = botTemplate(templateId);
  const ready = name.trim() && !busy && !computer.blocked;

  const apply = useCallback(
    (template: BotTemplate) => {
      const filled = applyBotTemplate({ name, title, instructions }, template);
      setName(filled.name);
      setTitle(filled.title);
      setInstructions(filled.instructions);
      setTemplateId(template.id);
      setBrowsing(false);
    },
    [instructions, name, title],
  );

  const startBlank = useCallback(() => {
    if (selected) {
      const cleared = clearBotTemplate({ name, title, instructions }, selected);
      setName(cleared.name);
      setTitle(cleared.title);
      setInstructions(cleared.instructions);
    }
    setTemplateId(null);
    setBrowsing(false);
  }, [instructions, name, selected, title]);

  async function create() {
    setBusy(true);
    setError("");
    try {
      const { bot } = await createBot(ORGANIZATION_ID, {
        name: name.trim(),
        title: title.trim(),
        roleDescription: title.trim(),
        visibility: "private",
        ...(withGuidedStart(instructions, guided)
          ? { instructions: withGuidedStart(instructions, guided) }
          : {}),
        ...(mascot ? { mascot } : {}),
        ...(computer.serverId ? { runsOn: computer.serverId } : {}),
      });
      router.dismiss();
      router.push({ pathname: "/bot", params: { botId: bot.id } });
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : t("Couldn't create the Bot. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  if (browsing) {
    return (
      <Screen>
        <SheetTitle title={t("New Bot")} />
        <ScrollScreen className="gap-5">
          <View style={styles.pickerHeader}>
            <Button size="sm" variant="ghost" onPress={() => setBrowsing(false)}>
              {t("Back")}
            </Button>
            <Text variant="heading" accessibilityRole="header">
              {t("Templates")}
            </Text>
          </View>
          <Text variant="caption" tone="muted">
            {t(
              "Pick a template to fill in the Bot's name, what it does and its instructions. You can change them before creating it.",
            )}
          </Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={t("Templates")}>
            <Rows testID="bot-template-list">
              {BOT_TEMPLATES.map((template) => (
                <TemplateRow
                  key={template.id}
                  template={template}
                  chosen={template.id === templateId}
                  onPress={() => apply(template)}
                />
              ))}
            </Rows>
          </View>
          <Button variant="outline" onPress={startBlank} testID="bot-template-blank">
            {t("Start from scratch")}
          </Button>
        </ScrollScreen>
      </Screen>
    );
  }

  return (
    // The title stays put above the form: in the form, the keyboard scrolling to Name would cut it off.
    <Screen>
      <SheetTitle title={t("New Bot")} />
      <ScrollScreen className="gap-5">
        <Notice message={error} />
        {selected ? (
          <View style={styles.templateBar} testID="bot-template-selected">
            <View style={styles.templateText}>
              <Text variant="label">{t(selected.templateName)}</Text>
              <Text variant="caption" tone="muted">
                {t(selected.summary)}
              </Text>
            </View>
            <Button
              size="sm"
              variant="outline"
              onPress={() => setBrowsing(true)}
              testID="bot-template-change"
            >
              {t("Change template")}
            </Button>
          </View>
        ) : (
          <View style={styles.templateBar}>
            <Button
              size="sm"
              variant="outline"
              onPress={() => setBrowsing(true)}
              testID="bot-template-browse"
            >
              {t("Browse templates")}
            </Button>
          </View>
        )}
        <BotLookField choice={mascot} onChange={setMascot} />
        <TextField isRequired>
          <Label>{t("Name")}</Label>
          <Input placeholder={t("Research")} value={name} onChangeText={setName} autoFocus />
        </TextField>
        <TextField>
          <Label>{t("What it does")}</Label>
          <Input
            placeholder={t("Finds and sums up what's out there")}
            value={title}
            onChangeText={setTitle}
          />
        </TextField>
        <TextField>
          <Label>{t("Instructions")}</Label>
          <TextArea
            placeholder={t("How it should work.")}
            value={instructions}
            onChangeText={setInstructions}
          />
        </TextField>
        <View style={styles.templateBar}>
          <View style={styles.templateText}>
            <Text variant="caption" tone="muted">
              {t(
                "The Bot asks a few questions first: what it should help with, how it should talk, and your name and time zone.",
              )}
            </Text>
          </View>
          <Button
            size="sm"
            variant={guided ? "primary" : "outline"}
            selected={guided}
            onPress={() => setGuided((on) => !on)}
            testID="bot-guided-start"
          >
            {t("Get to know me first")}
          </Button>
        </View>
        {computer.field}
        <Button isDisabled={!ready} onPress={() => void create()}>
          {t("Create")}
        </Button>
      </ScrollScreen>
    </Screen>
  );
}

const styles = StyleSheet.create((theme) => ({
  templateBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  templateText: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  pickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  templateRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
}));
