import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Plus from "lucide-react-native/icons/plus";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { useTranslation } from "react-i18next";
import type {
  BotKnowledgeAnyRequest,
  BotKnowledgeResult,
  BotPersonFact,
} from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";
import {
  createPersonFactsModel,
  matchesMemorySearch,
  type PersonFactsFailure,
  type PersonFactsModel,
  type PersonFactsState,
} from "./model";
import { PersonFactsImport } from "./paste-import";

/** What the Memory page needs from the host connection; the Owner session is the only caller. */
export interface BotsPersonFactsPort {
  /** False while the computer is offline or too old to know shared facts. */
  supported(serverId: string): boolean;
  request(serverId: string, request: BotKnowledgeAnyRequest): Promise<BotKnowledgeResult>;
}

const MAX_FACT = 4000;
const newFactId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `fact-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function usePersonFacts(serverId: string, port: BotsPersonFactsPort, active: boolean) {
  // The page rebuilds its port on unrelated changes; only the host and activity restart a read.
  const portRef = useRef(port);
  portRef.current = port;
  const model = useMemo<PersonFactsModel>(
    () =>
      createPersonFactsModel(
        {
          request: (request) => portRef.current.request(serverId, request),
          isCurrent: () => portRef.current.supported(serverId),
        },
        newFactId,
      ),
    [serverId],
  );
  useEffect(() => {
    if (!active) return undefined;
    void model.load();
    return () => model.dispose();
  }, [model, active]);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  return { model, state };
}

function useFailureText(): (failure: PersonFactsFailure, limit: number) => string {
  const { t } = useTranslation();
  return useCallback(
    (failure, limit) => {
      switch (failure) {
        case "conflict":
          return t("botsPersonMemory.conflict", {
            defaultValue: "This fact changed somewhere else. The list was refreshed. Try again.",
          });
        case "limit":
          return t("botsPersonMemory.limit", {
            defaultValue: "You can keep up to {{limit}} shared facts. Forget one to add another.",
            limit,
          });
        case "invalid":
          return t("botsPersonMemory.invalid", {
            defaultValue: "That fact can't be saved. Check the text and try again.",
          });
        case "denied":
          return t("botsPersonMemory.forbidden", {
            defaultValue: "Only the owner can change shared facts.",
          });
        default:
          return t("botsPersonMemory.failed", {
            defaultValue: "Couldn't save the change. Try again.",
          });
      }
    },
    [t],
  );
}

function FactEditor({
  fact,
  busy,
  onSave,
  onCancel,
}: {
  fact?: BotPersonFact;
  busy: boolean;
  onSave(text: string): void;
  onCancel(): void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(fact?.text ?? "");
  const save = useCallback(() => onSave(text), [onSave, text]);
  return (
    <View style={styles.editor} testID="person-fact-editor">
      <Field
        label={t("botsPersonMemory.fieldLabel", { defaultValue: "Fact" })}
        hint={t("botsPersonMemory.fieldHint", {
          defaultValue: "Given to every Bot when a conversation starts or resumes.",
        })}
      >
        <FormTextInput
          accessibilityLabel={t("botsPersonMemory.fieldLabel", {
            defaultValue: "Fact",
          })}
          initialValue={text}
          onChangeText={setText}
          maxLength={MAX_FACT}
          multiline
          autoFocus
          style={styles.input}
          testID="person-fact-input"
        />
      </Field>
      <View style={styles.actions}>
        <Button disabled={busy || !text.trim()} onPress={save} testID="person-fact-save">
          {t("botsPersonMemory.save", { defaultValue: "Save" })}
        </Button>
        <Button variant="ghost" disabled={busy} onPress={onCancel}>
          {t("botsPersonMemory.cancel", { defaultValue: "Cancel" })}
        </Button>
      </View>
    </View>
  );
}

function FactRow({
  fact,
  first,
  busy,
  editing,
  onEdit,
  onSave,
  onCancel,
  onToggle,
  onForget,
}: {
  fact: BotPersonFact;
  first: boolean;
  busy: boolean;
  editing: boolean;
  onEdit(fact: BotPersonFact): void;
  onSave(fact: BotPersonFact, text: string): void;
  onCancel(): void;
  onToggle(fact: BotPersonFact, enabled: boolean): void;
  onForget(fact: BotPersonFact): void;
}) {
  const { t } = useTranslation();
  const edit = useCallback(() => onEdit(fact), [onEdit, fact]);
  const forget = useCallback(() => onForget(fact), [onForget, fact]);
  const toggle = useCallback((enabled: boolean) => onToggle(fact, enabled), [onToggle, fact]);
  const save = useCallback((text: string) => onSave(fact, text), [onSave, fact]);
  const source =
    fact.source === "owner"
      ? t("botsPersonMemory.sourceOwner", { defaultValue: "Added by you" })
      : t("botsPersonMemory.sourceBot", { defaultValue: "Picked up by a Bot" });
  const status = fact.enabled
    ? t("botsPersonMemory.shared", { defaultValue: "Shared" })
    : t("botsPersonMemory.paused", { defaultValue: "Paused" });
  const label = t("botsPersonMemory.use", {
    defaultValue: "Use this fact: {{fact}}",
    fact: fact.text.slice(0, 60),
  });
  return (
    <View
      style={[styles.factRow, !first && settingsStyles.rowBorder]}
      testID={`person-fact-${fact.id}`}
    >
      {editing ? (
        <FactEditor fact={fact} busy={busy} onSave={save} onCancel={onCancel} />
      ) : (
        <>
          <View style={styles.factHead}>
            <Text
              style={[styles.factText, !fact.enabled && styles.factTextPaused]}
              numberOfLines={8}
            >
              {fact.text}
            </Text>
            <Switch
              value={fact.enabled}
              disabled={busy}
              onValueChange={toggle}
              accessibilityLabel={label}
              testID={`person-fact-use-${fact.id}`}
            />
          </View>
          <Text style={settingsStyles.rowHint}>
            {source} · {status}
          </Text>
          <View style={styles.actions}>
            <Button size="sm" variant="outline" disabled={busy} onPress={edit}>
              {t("botsPersonMemory.edit", { defaultValue: "Edit" })}
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onPress={forget}>
              {t("botsPersonMemory.forget", { defaultValue: "Forget" })}
            </Button>
          </View>
        </>
      )}
    </View>
  );
}

function EveryBotInstructions({
  saved,
  busy,
  model,
}: {
  saved: string;
  busy: boolean;
  model: PersonFactsModel;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(saved);
  const save = useCallback(() => void model.saveInstructions(text), [model, text]);
  const label = t("botsPersonMemory.everyTitle", {
    defaultValue: "Instructions for every Bot",
  });
  return (
    <SettingsSection title={label} testID="every-bot-instructions">
      <View style={styles.editor}>
        <Field
          label={label}
          hint={t("botsPersonMemory.everyHint", {
            defaultValue: "Every Bot on this computer follows these in new conversations.",
          })}
        >
          <FormTextInput
            accessibilityLabel={label}
            initialValue={saved}
            onChangeText={setText}
            maxLength={MAX_FACT}
            multiline
            style={styles.input}
            testID="every-bot-instructions-input"
          />
        </Field>
        <View style={styles.actions}>
          <Button
            size="sm"
            disabled={busy || text.trim() === saved}
            onPress={save}
            testID="every-bot-instructions-save"
          >
            {t("botsPersonMemory.save", { defaultValue: "Save" })}
          </Button>
        </View>
      </View>
    </SettingsSection>
  );
}

/** The distinct page states, kept apart so each says what is actually wrong. */
function stateNote(
  state: PersonFactsState,
  t: ReturnType<typeof useTranslation>["t"],
): string | null {
  if (state.status === "loading")
    return t("botsPersonMemory.loading", {
      defaultValue: "Loading shared facts…",
    });
  if (state.status === "denied")
    return t("botsPersonMemory.denied", {
      defaultValue: "Only the owner of this computer can see or change shared facts.",
    });
  if (state.status === "error")
    return t("botsPersonMemory.loadError", {
      defaultValue: "Couldn't load shared facts.",
    });
  if (!state.facts.length)
    return t("botsPersonMemory.empty", {
      defaultValue: "No shared facts yet. Add one with Remember a fact.",
    });
  return null;
}

function sharedTitle(computerName: string | null, t: ReturnType<typeof useTranslation>["t"]) {
  const title = t("botsPersonMemory.title", { defaultValue: "Shared with all your Bots" });
  if (!computerName) return title;
  const on = t("botsPersonMemory.computer", { defaultValue: "On {{name}}", name: computerName });
  return `${title} · ${on}`;
}

function PersonFactsLive({
  serverId,
  computerName,
  port,
  active,
  query = "",
}: {
  serverId: string;
  computerName: string | null;
  port: BotsPersonFactsPort;
  active: boolean;
  query?: string;
}) {
  const { t } = useTranslation();
  const { model, state } = usePersonFacts(serverId, port, active);
  const failureText = useFailureText();
  // A phone has no room for this button beside the heading, so it sits under the facts.
  const compact = useIsCompactFormFactor();
  // `null` closed, "new" adding, otherwise the id of the fact being edited.
  const [editing, setEditing] = useState<string | null>(null);
  const ready = state.status === "ready";
  const full = state.facts.length >= state.limit;
  const startAdd = useCallback(() => {
    model.dismissFailure();
    setEditing("new");
  }, [model]);
  const cancel = useCallback(() => setEditing(null), []);
  const edit = useCallback(
    (fact: BotPersonFact) => {
      model.dismissFailure();
      setEditing(fact.id);
    },
    [model],
  );
  const saveNew = useCallback(
    async (text: string) => {
      if (await model.save({ text, enabled: true })) setEditing(null);
    },
    [model],
  );
  const saveEdit = useCallback(
    async (fact: BotPersonFact, text: string) => {
      if (await model.save({ text, enabled: fact.enabled, fact })) setEditing(null);
    },
    [model],
  );
  const toggle = useCallback(
    (fact: BotPersonFact, enabled: boolean) => void model.save({ text: fact.text, enabled, fact }),
    [model],
  );
  const forget = useCallback((fact: BotPersonFact) => void model.remove(fact), [model]);
  const reload = useCallback(() => void model.load(), [model]);
  const addButton = useMemo(
    () => (
      <Button
        size={compact ? undefined : "sm"}
        leftIcon={Plus}
        onPress={startAdd}
        disabled={!ready || state.busy || full}
        testID="person-fact-add"
      >
        {t("botsPersonMemory.add", { defaultValue: "Remember a fact" })}
      </Button>
    ),
    [t, compact, startAdd, ready, state.busy, full],
  );
  const trailing = useMemo(
    () => (
      <View style={styles.headerActions}>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={RefreshCw}
          accessibilityLabel={t("Refresh memories")}
          onPress={reload}
          disabled={state.busy}
        />
        {compact ? null : addButton}
      </View>
    ),
    [t, reload, state.busy, compact, addButton],
  );
  // The fact being edited stays in view whatever is searched for.
  const shown = state.facts.filter(
    (fact) => fact.id === editing || matchesMemorySearch(query, fact.text),
  );
  const note =
    stateNote(state, t) ??
    (shown.length
      ? null
      : t("botsPersonMemory.noMatch", {
          defaultValue: "No memories match your search.",
        }));
  const title = sharedTitle(computerName, t);
  return (
    <>
      <SettingsSection
        title={title}
        info={t("botsPersonMemory.hint", {
          defaultValue:
            "Facts you add are shared with all your Bots on this computer. Facts a Bot picks up while working stay with that Bot.",
        })}
        trailing={trailing}
        testID="person-facts"
      >
        {state.failure ? (
          <View style={styles.failure} accessibilityRole="alert" testID="person-facts-failure">
            <Text style={styles.failureText}>{failureText(state.failure, state.limit)}</Text>
          </View>
        ) : null}
        <View style={settingsStyles.card}>
          {editing === "new" ? (
            <View style={styles.factRow}>
              <FactEditor busy={state.busy} onSave={saveNew} onCancel={cancel} />
            </View>
          ) : null}
          {shown.map((fact, index) => (
            <FactRow
              key={fact.id}
              fact={fact}
              first={index === 0 && editing !== "new"}
              busy={state.busy}
              editing={editing === fact.id}
              onEdit={edit}
              onSave={saveEdit}
              onCancel={cancel}
              onToggle={toggle}
              onForget={forget}
            />
          ))}
          {note ? (
            <View
              style={[
                styles.factRow,
                (shown.length > 0 || editing === "new") && settingsStyles.rowBorder,
              ]}
            >
              <Text style={settingsStyles.rowHint} testID="person-facts-note">
                {note}
              </Text>
              {state.status === "error" ? (
                <View style={styles.actions}>
                  <Button size="sm" variant="outline" onPress={reload} disabled={state.busy}>
                    {t("botsPersonMemory.retry", { defaultValue: "Try again" })}
                  </Button>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
        {compact && editing !== "new" ? addButton : null}
        {ready ? <PersonFactsImport model={model} state={state} maxChars={MAX_FACT} /> : null}
        {ready && state.facts.length ? (
          <Text style={settingsStyles.rowHint} testID="person-facts-count">
            {t("botsPersonMemory.count", {
              defaultValue: "{{count}} of {{limit}} facts",
              count: state.facts.length,
              limit: state.limit,
            })}
          </Text>
        ) : null}
      </SettingsSection>
      {ready ? (
        <EveryBotInstructions
          key={state.everyBot?.revision ?? ""}
          saved={state.everyBot?.text ?? ""}
          busy={state.busy}
          model={model}
        />
      ) : null}
    </>
  );
}

/**
 * Shared person-level facts: what the Owner tells every Bot. Structure of the Memory
 * page (Remember a fact, a row per fact with where it came from, Edit, Forget and a Use switch).
 * An offline or older computer gets the unavailable note and no request is sent.
 */
export function BotsPersonFacts({
  serverId,
  computerName,
  port,
  active,
  query,
}: {
  serverId: string;
  computerName: string | null;
  port: BotsPersonFactsPort;
  active: boolean;
  /** Only facts matching this search are listed. */
  query?: string;
}) {
  const { t } = useTranslation();
  if (!port.supported(serverId))
    return (
      <SettingsSection
        title={t("botsPersonMemory.title", {
          defaultValue: "Shared with all your Bots",
        })}
        testID="person-facts"
      >
        <View style={settingsStyles.card}>
          <View style={settingsStyles.row}>
            <Text style={settingsStyles.rowHint} testID="person-facts-note">
              {t("botsPersonMemory.unavailable", {
                defaultValue:
                  "Shared facts are unavailable until this computer is connected and up to date.",
              })}
            </Text>
          </View>
        </View>
      </SettingsSection>
    );
  return (
    <PersonFactsLive
      serverId={serverId}
      computerName={computerName}
      port={port}
      active={active}
      query={query}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  factRow: { padding: theme.spacing[4], gap: theme.spacing[2] },
  factHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  factText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  factTextPaused: { color: theme.colors.foregroundMuted },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  editor: { gap: theme.spacing[3] },
  input: { minHeight: 96, textAlignVertical: "top" },
  failure: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.statusDanger,
    backgroundColor: theme.colors.surface1,
  },
  failureText: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
}));
