// New Bot in Amble's new layout: the shared form's look, name, what it does, instructions and
// computer, with Amble's Bot templates to fill in the starting fields. A template grants nothing;
// it only writes the same fields the person can edit before Create.
import { useCallback, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { BotFromFile } from "../bot-extras/from-file";
import { botNames, deletePreset, numberedName } from "../bot-extras/presets";
import type { BotPreset } from "../bot-extras/model";
import { botExtrasStore, useBotExtras } from "../bot-extras/store";
import { useBotsStrings } from "../kit/strings";
import { Button } from "../kit/compat/heroui/button";
import { Input } from "../kit/compat/heroui/input";
import { Label } from "../kit/compat/heroui/label";
import { TextArea } from "../kit/compat/heroui/text-area";
import { TextField } from "../kit/compat/heroui/text-field";
import { router, useLocalSearchParams } from "../kit/compat/expo-router";
import { dotsRepository as repository } from "../device-store";
import { selectBotsModel } from "../model-selection";
import { LinkedAgent, type ConnectedAgent } from "./linked-agent";
import {
  BotLookField,
  Notice,
  Screen,
  ScrollScreen,
  SheetTitle,
  Text,
  useNewBotComputer,
} from "../kit/components";
import { createBot } from "../seams/api/bots";
import { ORGANIZATION_ID } from "../seams/principal";
import { applyBotTemplate, botTemplate, clearBotTemplate, type BotTemplate } from "./bot-templates";
import { withGuidedStart } from "./guided-start";
import { Switch } from "@/components/ui/switch";
import { templateBallChoice } from "./template-ball";
import { TemplateLibrary } from "./template-library";

export default function NewBotScreen() {
  const { t } = useBotsStrings();
  const { t: tApp } = useTranslation();
  const [fromFile, setFromFile] = useState(false);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [mascot, setMascot] = useState<string | undefined>();
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [preset, setPreset] = useState<BotPreset | null>(null);
  const { presets, newBotModel } = useBotExtras();
  // The Bots panel's Browse templates opens the form on its templates.
  const { templates } = useLocalSearchParams<{ templates?: string }>();
  const [guided, setGuided] = useState(false);
  const [browsing, setBrowsing] = useState(templates === "1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const computer = useNewBotComputer();
  const { agentAddress } = useLocalSearchParams<{ agentAddress?: string }>();
  const [agent, setAgent] = useState<ConnectedAgent | null>(null);
  const connected = useCallback((next: ConnectedAgent) => {
    setAgent(next);
    setName((current) => current || next.name);
  }, []);
  const selected = botTemplate(templateId);
  const ready = name.trim() && !busy && !computer.blocked;

  const apply = useCallback(
    (template: BotTemplate) => {
      const filled = applyBotTemplate({ name, title, instructions }, template);
      setName(filled.name);
      setTitle(filled.title);
      setInstructions(filled.instructions);
      setTemplateId(template.id);
      setPreset(null);
      setMascot(templateBallChoice(template));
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
      // The template's ball goes with it; a ball the person picked stays.
      setMascot((current) => (current === templateBallChoice(selected) ? undefined : current));
    }
    setTemplateId(null);
    setPreset(null);
    setBrowsing(false);
  }, [instructions, name, selected, title]);

  const startFromPreset = useCallback((next: BotPreset) => {
    setName(numberedName(next.name, botNames(repository.getSnapshot().data)));
    setTitle(next.identity ?? "");
    setInstructions(next.instructions);
    setMascot(next.mascot);
    setPreset(next);
    setTemplateId(null);
    setBrowsing(false);
  }, []);
  const removePreset = useCallback(
    (presetId: string) => {
      botExtrasStore
        .change((current) => deletePreset(current, presetId))
        .catch(() => setError(t("Couldn't do that. Try again.")));
    },
    [t],
  );

  const openBot = useCallback((botId: string) => {
    router.dismiss();
    router.push({ pathname: "/bot", params: { botId } });
  }, []);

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
      const binding =
        agent && agent.serverId === computer.serverId
          ? { serverId: agent.serverId, provider: agent.provider, model: "agent" }
          : newBotModel?.serverId === computer.serverId
            ? newBotModel
            : null;
      if (binding) repository.change((current) => selectBotsModel(current, bot.id, binding));
      if (preset?.playbooks.length) {
        // The Bot already exists, so a failed copy must not send the person back to Create.
        await botExtrasStore
          .change((current) => ({
            ...current,
            playbooks: { ...current.playbooks, [bot.id]: preset.playbooks },
          }))
          .catch(() => undefined);
      }
      // The questions start with the first message; it is left unsent for the person to send.
      if (guided) {
        repository.change((current) => ({
          ...current,
          tasks: { ...current.tasks, [bot.id]: t("Get to know me. Ask me your questions.") },
        }));
      }
      openBot(bot.id);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : t("Couldn't create the Bot. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  if (fromFile) {
    return (
      <Screen>
        <SheetTitle title={t("New Bot")} />
        <ScrollScreen className="gap-5">
          <View style={styles.templateBar}>
            <Button
              size="sm"
              variant="ghost"
              onPress={() => setFromFile(false)}
              testID="bot-from-file-back"
            >
              {t("Back")}
            </Button>
          </View>
          <BotFromFile onCreated={openBot} />
        </ScrollScreen>
      </Screen>
    );
  }

  if (browsing) {
    return (
      <TemplateLibrary
        chosenId={templateId}
        onUse={apply}
        presets={presets}
        onUsePreset={startFromPreset}
        onDeletePreset={removePreset}
        onBlank={startBlank}
        onBack={() => setBrowsing(false)}
      />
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
            <Button
              size="sm"
              variant="ghost"
              onPress={() => setFromFile(true)}
              testID="bot-from-file-open"
            >
              {tApp("botExtras.fromFile.open")}
            </Button>
          </View>
        )}
        {agentAddress ? (
          <LinkedAgent
            address={agentAddress}
            serverId={computer.serverId}
            connected={agent}
            onConnected={connected}
          />
        ) : null}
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
            <Text variant="label">{t("Get to know me first")}</Text>
            <Text variant="caption" tone="muted">
              {t(
                "The Bot asks a few questions first: what it should help with, how it should talk, and your name and time zone.",
              )}
            </Text>
          </View>
          <Switch
            value={guided}
            onValueChange={setGuided}
            accessibilityLabel={t("Get to know me first")}
            testID="bot-guided-start"
          />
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
}));
