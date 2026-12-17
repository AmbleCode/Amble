// New bot and New project from the selector's + menu (and every other New bot button): each opens
// its form in the same kind of modal over what is shown. Closing one makes nothing; Create lands on
// what was made.
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { generateDraftId } from "@/stores/draft-keys";
import { openAmbleHelper } from "../amble-helper";
import { addBotsProject, editBotsProject } from "../actions";
import { dotsRepository as repository } from "../device-store";
import { ContentSizedScreen } from "../kit/components/screen";
import { Row, Rows } from "../kit/components/rows";
import { Text } from "../kit/components/text";
import { SharedScreen, type SharedLocation } from "../kit/compat/expo-router";
import { useBotsStrings } from "../kit/strings";
import { SHARED_SCREENS } from "./screens";

const NEW_BOT: SharedLocation = { view: "new-bot", params: {} };
/** As many projects as one device holds. */
export const PROJECT_LIMIT = 64;

/** The shared New Bot form: a look, a name, what it does and how it should work. */
export function NewBotModal({ close }: { close(): void }) {
  const { t } = useBotsStrings();
  const { t: translate } = useTranslation();
  const header = useMemo(() => ({ title: t("New Bot") }), [t]);
  const Screen = SHARED_SCREENS["new-bot"];
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const askAmble = useCallback(async () => {
    if (asking) return;
    setAsking(true);
    setProblem("");
    try {
      await openAmbleHelper(translate, close);
    } catch {
      setProblem(t("Couldn't create the Bot. Try again."));
    } finally {
      setAsking(false);
    }
  }, [asking, close, t, translate]);
  return (
    <AdaptiveModalSheet
      visible
      onClose={close}
      header={header}
      desktopMaxWidth={520}
      testID="bots-next-new-bot"
    >
      <View style={styles.form}>
        <View style={styles.starter}>
          <Rows>
            <Row
              title={t("Ask Amble")}
              description={t("Make a Bot that answers questions about Amble.")}
              onPress={() => void askAmble()}
              disabled={asking}
              testID="bots-next-ask-amble"
            />
          </Rows>
          {problem ? (
            <Text variant="caption" tone="danger" accessibilityRole="alert">
              {problem}
            </Text>
          ) : null}
        </View>
        {Screen ? (
          <ContentSizedScreen.Provider value>
            <SharedScreen location={NEW_BOT}>
              <Screen />
            </SharedScreen>
          </ContentSizedScreen.Provider>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

/** A new project, named, with its own new Space, as the Projects page makes one. */
export function NewProjectModal({
  close,
  created,
}: {
  close(): void;
  created(projectId: string): void;
}) {
  const { t } = useBotsStrings();
  // Focusing inside the opening phone sheet scrolls the whole page and cuts the sheet off.
  const compact = useIsCompactFormFactor();
  const header = useMemo(() => ({ title: t("New project") }), [t]);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const submit = useCallback(() => {
    if (!name.trim()) return;
    const id = generateDraftId();
    const spaceId = generateDraftId();
    let saved = false;
    try {
      saved = Boolean(
        repository.change((current) =>
          editBotsProject(addBotsProject(current, id, spaceId), id, { name: name.trim() }),
        ),
      );
    } catch {
      saved = false;
    }
    if (saved) created(id);
    else setProblem(t("Could not create the project. DOTS_PROJECT_UNSAVED"));
  }, [created, name, t]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button variant="outline" onPress={close}>
          {t("Cancel")}
        </Button>
        <Button disabled={!name.trim()} onPress={submit} testID="bots-next-new-project-submit">
          {t("Create project")}
        </Button>
      </View>
    ),
    [close, name, submit, t],
  );
  return (
    <AdaptiveModalSheet
      visible
      onClose={close}
      header={header}
      desktopMaxWidth={520}
      footer={footer}
      testID="bots-next-new-project"
    >
      <View style={styles.form}>
        <Field label={t("Name")} error={problem || undefined}>
          <FormTextInput
            accessibilityLabel={t("Name")}
            initialValue={name}
            autoFocus={!compact}
            maxLength={160}
            onChangeText={setName}
            onSubmitEditing={submit}
            testID="bots-next-new-project-name"
          />
        </Field>
        <Text variant="caption" tone="muted">
          {t("This creates a new project with its own new Space.")}
        </Text>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[4] },
  starter: { gap: theme.spacing[2] },
  footer: { flex: 1, flexDirection: "row", justifyContent: "flex-end", gap: theme.spacing[2] },
}));
