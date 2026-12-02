/**
 * "Memory from an app" for one Bot conversation (ADR-0349). Portions
 * Copyright (c) 2026 CopilotKit (MIT; see legal/third-party-notices.txt),
 * redrawn with Amble's controls. The copied text is shown as it is, as plain text.
 */
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { SongBotMemorySourceView } from "@getpaseo/protocol/song-bot-memory-source";
import type { SongConnectionCatalog } from "@getpaseo/protocol/song-connections";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { botsAppMemoryResources } from "@/i18n/resources/bots-app-memory";
import { styles } from "../connections/styles";
import {
  captureOperation,
  eligibleOperations,
  expiryFrom,
  MEMORY_SOURCE_DURATIONS,
  statusKey,
} from "./model";
import {
  useBotAppMemory,
  type BotAppMemoryPorts,
  type BotAppMemoryTarget,
} from "./use-memory-source";

const DEFAULTS: Record<string, string> = botsAppMemoryResources.en;

function useMemoryText() {
  const { t } = useTranslation();
  return useCallback(
    (key: keyof typeof botsAppMemoryResources.en, values?: Record<string, unknown>) =>
      t(`botsAppMemory.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values }),
    [t],
  );
}

type Memory = ReturnType<typeof useBotAppMemory>;

function AddSource({
  catalog,
  memory,
  active,
  onDone,
}: {
  catalog: SongConnectionCatalog | null;
  memory: Memory;
  active: boolean;
  onDone(): void;
}) {
  const tx = useMemoryText();
  const choices = useMemo(() => eligibleOperations(catalog), [catalog]);
  const [picked, setPicked] = useState<string | null>(null);
  const [args, setArgs] = useState("{}");
  const [days, setDays] = useState<string>(String(MEMORY_SOURCE_DURATIONS[0]));
  const choice = choices.find((row) => row.id === picked) ?? null;
  const operation = choice ? captureOperation(choice, args) : null;

  const options = useMemo<SelectFieldOption<string>[]>(
    () =>
      choices.map((row) => ({
        id: row.id,
        value: row.id,
        label: tx(row.kind, { name: row.name }),
      })),
    [choices, tx],
  );
  const display = useMemo(
    () => (choice ? { label: tx(choice.kind, { name: choice.name }) } : null),
    [choice, tx],
  );
  const durations = useMemo<SelectFieldOption<string>[]>(
    () =>
      MEMORY_SOURCE_DURATIONS.map((value) => ({
        id: String(value),
        value: String(value),
        label: tx("days", { count: value }),
      })),
    [tx],
  );
  const duration = useMemo(() => ({ label: tx("days", { count: Number(days) }) }), [days, tx]);

  const save = useCallback(async () => {
    if (!catalog || !operation) return;
    if (await memory.save(catalog, operation, expiryFrom(Date.now(), Number(days)))) onDone();
  }, [catalog, operation, memory, days, onDone]);

  if (!catalog) return <Text style={styles.muted}>{tx("chooseApp")}</Text>;
  if (choices.length === 0) return <Text style={styles.muted}>{tx("noEligible")}</Text>;
  return (
    <View style={styles.section}>
      <SelectField
        label={tx("operation")}
        value={choice ? choice.id : null}
        selectedDisplay={display}
        options={options}
        onChange={setPicked}
        placeholder={tx("operationPlaceholder")}
        emptyText={tx("noEligible")}
        disabled={!active || memory.busy}
        testID="bot-app-memory-operation"
      />
      {choice?.kind === "tool" ? (
        <Field label={tx("arguments")} error={operation ? null : tx("argumentsInvalid")}>
          <FormTextInput
            initialValue={args}
            onChangeText={setArgs}
            multiline
            autoCapitalize="none"
            invalid={!operation}
            editable={active && !memory.busy}
            accessibilityLabel={tx("arguments")}
            testID="bot-app-memory-arguments"
          />
        </Field>
      ) : null}
      <SelectField
        label={tx("duration")}
        value={days}
        selectedDisplay={duration}
        options={durations}
        onChange={setDays}
        placeholder={tx("duration")}
        emptyText={tx("duration")}
        disabled={!active || memory.busy}
        testID="bot-app-memory-duration"
      />
      <View style={styles.row}>
        <Button
          size="sm"
          onPress={save}
          disabled={!active || memory.busy || !operation}
          testID="bot-app-memory-save"
        >
          {memory.busy ? tx("saving") : tx("save")}
        </Button>
      </View>
    </View>
  );
}

function SavedSource({ source }: { source: SongBotMemorySourceView }) {
  const tx = useMemoryText();
  const when = (at: number) => new Date(at).toLocaleString();
  return (
    <View style={styles.record} testID="bot-app-memory-source">
      <Text selectable style={styles.text}>
        {tx("reads", { operation: source.operationName, app: source.serverName })}
      </Text>
      <Text
        style={source.status === "ok" ? styles.muted : styles.error}
        accessibilityRole={source.status === "ok" ? undefined : "alert"}
      >
        {tx(statusKey(source), {
          when: source.copiedAt === null ? "" : when(source.copiedAt),
        })}
      </Text>
      <Text style={styles.muted}>{tx("until", { when: when(source.expiresAt) })}</Text>
      {source.text !== null ? (
        <>
          <Text style={styles.title}>{tx("copy")}</Text>
          {source.status !== "ok" && source.copiedAt !== null ? (
            <Text style={styles.muted}>{tx("statusOk", { when: when(source.copiedAt) })}</Text>
          ) : null}
          {!source.current && source.status !== "memory_off" ? (
            <Text style={styles.muted}>{tx("staleNote")}</Text>
          ) : null}
          {source.truncated ? <Text style={styles.muted}>{tx("cutNote")}</Text> : null}
          <Text selectable style={styles.muted} testID="bot-app-memory-copy">
            {source.text}
          </Text>
        </>
      ) : null}
    </View>
  );
}

export function BotAppMemorySection({
  target,
  catalog,
  ports,
  confirm,
  active,
}: {
  target: BotAppMemoryTarget;
  /** The app chosen above in the same panel; null until one is. */
  catalog: SongConnectionCatalog | null;
  ports: BotAppMemoryPorts;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
  }): Promise<boolean>;
  active: boolean;
}) {
  const tx = useMemoryText();
  const memory = useBotAppMemory(target, ports, active);
  const [changing, setChanging] = useState(false);
  const done = useCallback(() => setChanging(false), []);
  const toggle = useCallback(() => setChanging((value) => !value), []);
  const { remove } = memory;
  const confirmRemove = useCallback(async () => {
    if (
      await confirm({
        title: tx("removeTitle"),
        message: tx("removeMessage"),
        confirmLabel: tx("remove"),
        destructive: true,
      })
    )
      await remove();
  }, [confirm, remove, tx]);
  const source = memory.loaded.status === "ready" ? memory.loaded.source : null;

  return (
    <View style={styles.section} testID="bot-app-memory">
      <Text style={styles.title}>{tx("title")}</Text>
      <Text style={styles.muted}>{tx("intro")}</Text>
      {memory.loaded.status === "loading" ? (
        <Text style={styles.muted} accessibilityRole="progressbar">
          {tx("loading")}
        </Text>
      ) : null}
      {memory.loaded.status === "failed" ? (
        <View style={styles.row}>
          <Text style={styles.error} accessibilityRole="alert">
            {tx("loadFailed")}
          </Text>
          <Button size="sm" variant="outline" disabled={!active} onPress={memory.reload}>
            {tx("retry")}
          </Button>
        </View>
      ) : null}
      {source ? (
        <>
          <SavedSource source={source} />
          <View style={styles.row}>
            <Button
              size="sm"
              variant="outline"
              disabled={!active || memory.busy || source.status === "needs_review"}
              onPress={memory.readNow}
              testID="bot-app-memory-read"
            >
              {memory.busy ? tx("saving") : tx("readNow")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!active || memory.busy}
              onPress={toggle}
              testID="bot-app-memory-change"
            >
              {changing ? tx("cancel") : tx("change")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!active || memory.busy}
              onPress={confirmRemove}
              testID="bot-app-memory-remove"
            >
              {tx("remove")}
            </Button>
          </View>
        </>
      ) : null}
      {memory.loaded.status === "ready" && !source ? (
        <Text style={styles.muted}>{tx("none")}</Text>
      ) : null}
      {memory.loaded.status === "ready" && (!source || changing) ? (
        <AddSource catalog={catalog} memory={memory} active={active} onDone={done} />
      ) : null}
      {memory.problem ? (
        <Text style={styles.error} accessibilityRole="alert">
          {tx(memory.problem)}
        </Text>
      ) : null}
    </View>
  );
}
