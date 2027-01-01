import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { TextFileSelection } from "@/components/settings/text-file-selection";
import { Button } from "@/components/ui/button";
import { generateDraftId } from "@/stores/draft-keys";
import { dotsRepository } from "../device-store";
import {
  addBotFileExtras,
  addFromBotFile,
  BOT_FILE_MAX_BYTES,
  parseBotFile,
  type BotFile,
} from "./bot-file";
import { styles, TextBox } from "./fields";
import { botExtrasStore } from "./store";

/**
 * New Bot from a shared Bot or team file. It shows what the file holds first; Create writes the
 * Bots' words and looks only, so nothing in a file can grant access or start a schedule.
 */
export function BotFromFile({ onCreated }: { onCreated(botId: string): void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  // The box reads its text once, so a chosen file remounts it.
  const [picked, setPicked] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = text.trim() ? parseBotFile(text) : null;

  const start = useCallback(() => setError(""), []);
  const choose = useCallback((next: string) => {
    setText(next);
    setPicked((value) => value + 1);
  }, []);
  const failed = useCallback(
    (reason: "fileFailed" | "tooLarge") => setError(t(`botExtras.fromFile.${reason}`)),
    [t],
  );

  const create = useCallback(
    async (from: BotFile) => {
      setBusy(true);
      setError("");
      try {
        let added: ReturnType<typeof addFromBotFile> | null = null;
        const saved = dotsRepository.change((current) => {
          added = addFromBotFile(current, from, generateDraftId);
          return added.data;
        });
        const result = added as ReturnType<typeof addFromBotFile> | null;
        if (!saved || !result) throw new Error("BOT_NOT_SAVED");
        // The Bots exist now, so a failed copy of their extras must not invite a second Create.
        await botExtrasStore
          .change((current) => addBotFileExtras(current, from, result))
          .catch(() => undefined);
        onCreated(result.botIds[0]!);
      } catch {
        setError(t("botExtras.fromFile.createFailed"));
        setBusy(false);
      }
    },
    [onCreated, t],
  );
  const press = useCallback(() => {
    if (file) void create(file);
  }, [create, file]);

  return (
    <View style={styles.body} testID="bot-from-file">
      <Text style={styles.note}>{t("botExtras.fromFile.info")}</Text>
      <View style={styles.actions}>
        <TextFileSelection
          label={t("botExtras.fromFile.choose")}
          nativeHint={t("botExtras.fromFile.pasteHint")}
          maxBytes={BOT_FILE_MAX_BYTES}
          onStart={start}
          onSelect={choose}
          onError={failed}
          disabled={busy}
        />
      </View>
      <TextBox
        key={picked}
        label={t("botExtras.fromFile.text")}
        value={text}
        onChange={setText}
        multiline
        testID="bot-from-file-text"
      />
      {!!text.trim() && !file && (
        <Text style={styles.error} accessibilityRole="alert">
          {t("botExtras.fromFile.invalid")}
        </Text>
      )}
      {file && <Contents file={file} />}
      {!!error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <Button onPress={press} disabled={!file || busy} testID="bot-from-file-create">
        {file?.team ? t("botExtras.fromFile.createTeam") : t("botExtras.fromFile.create")}
      </Button>
    </View>
  );
}

function Contents({ file }: { file: BotFile }) {
  const { t } = useTranslation();
  const left = Object.entries(file.left).filter(([, count]) => count > 0);
  return (
    <View style={styles.body} testID="bot-from-file-contents">
      {file.team && (
        <Text style={styles.label}>{t("botExtras.fromFile.team", { name: file.team.name })}</Text>
      )}
      {file.bots.map((bot, index) => (
        // eslint-disable-next-line react/no-array-index-key -- a file's Bots never reorder.
        <View key={index}>
          <Text style={styles.label}>{bot.name}</Text>
          <Text style={styles.note} numberOfLines={6}>
            {bot.instructions || t("botExtras.history.noInstructions")}
          </Text>
        </View>
      ))}
      {left.map(([kind, count]) => (
        <Text key={kind} style={styles.note}>
          {t(`botExtras.fromFile.left.${kind}`, { count })}
        </Text>
      ))}
    </View>
  );
}
