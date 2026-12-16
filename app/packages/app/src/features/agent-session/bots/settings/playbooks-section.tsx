import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { BotPlaybook } from "@getpaseo/protocol/bot-knowledge";
import { requestBotsKnowledge, supportsBotsKnowledge } from "../host-capabilities";
import type { Dot, DotsData } from "../model";

interface Draft {
  id?: string;
  name: string;
  triggers: string;
  instructions: string;
}

/** Owner-only playbooks for one Bot, kept on the computer where its chat runs. */
export function BotPlaybooksSection({
  dot,
  data,
  serverId,
}: {
  dot: Dot;
  data: DotsData;
  serverId: string | null;
}) {
  const { t } = useTranslation();
  const chat = data.chats
    .filter((row) => row.dotId === dot.id && row.serverId === serverId && row.agentId)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  const agentId = chat?.agentId ?? null;
  const supported = !!serverId && supportsBotsKnowledge(serverId);
  const [playbooks, setPlaybooks] = useState<BotPlaybook[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    setPlaybooks([]);
    setLoaded(false);
    setUnavailable(false);
    setError("");
    setDraft(null);
    if (!serverId || !agentId || !supported) return;
    let cancelled = false;
    void requestBotsKnowledge(serverId, { action: "list_playbooks", agentId })
      .then((result) => {
        if (cancelled) return undefined;
        if (result.type === "playbooks") setPlaybooks(result.playbooks);
        else setUnavailable(true);
        setLoaded(true);
        return undefined;
      })
      .catch(() => {
        if (cancelled) return;
        setUnavailable(true);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [agentId, serverId, supported]);

  const run = useCallback(
    async (
      request:
        | {
            action: "save_playbook";
            agentId: string;
            playbookId?: string;
            name: string;
            triggers: string[];
            instructions: string;
          }
        | { action: "delete_playbook"; agentId: string; playbookId: string },
      done?: () => void,
    ) => {
      if (!serverId || !agentId) return;
      setBusy(true);
      setError("");
      try {
        const result = await requestBotsKnowledge(serverId, request);
        if (result.type !== "playbooks") throw new Error("PLAYBOOKS_UNAVAILABLE");
        setPlaybooks(result.playbooks);
        done?.();
      } catch {
        setError(t("Could not save this playbook."));
      } finally {
        setBusy(false);
      }
    },
    [agentId, serverId, t],
  );

  const save = () => {
    if (!draft || !agentId) return;
    const triggers = draft.triggers
      .split(/[\n,]+/u)
      .map((value) => value.trim())
      .filter(Boolean);
    if (!draft.name.trim() || !triggers.length || !draft.instructions.trim()) {
      setError(t("Add a name, trigger words and instructions."));
      return;
    }
    void run(
      {
        action: "save_playbook",
        agentId,
        ...(draft.id ? { playbookId: draft.id } : {}),
        name: draft.name.trim(),
        triggers,
        instructions: draft.instructions.trim(),
      },
      () => setDraft(null),
    );
  };

  return (
    <SettingsSection title={t("Playbooks")} testID="bot-settings-playbooks">
      <SettingsCard>
        <View style={styles.body}>
          <Text style={styles.hint}>
            {t(
              "How-to guides that load only when the first message contains a trigger word. They grant no tools or permissions.",
            )}
          </Text>
          {!serverId || !agentId ? (
            <Text style={styles.hint}>
              {t("Start a chat with this Bot on its computer to add playbooks.")}
            </Text>
          ) : !supported || unavailable ? (
            <Text style={styles.hint}>{t("Playbooks need a newer Amble on this computer.")}</Text>
          ) : !loaded ? (
            <Text style={styles.hint}>{t("Loading playbooks…")}</Text>
          ) : (
            <>
              {playbooks.map((playbook) => (
                <View key={playbook.id} style={styles.row}>
                  <View style={styles.grow}>
                    <Text style={styles.name}>{playbook.name}</Text>
                    <Text style={styles.hint}>{playbook.triggers.join(", ")}</Text>
                  </View>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onPress={() =>
                      setDraft({
                        id: playbook.id,
                        name: playbook.name,
                        triggers: playbook.triggers.join(", "),
                        instructions: playbook.instructions,
                      })
                    }
                  >
                    {t("Edit")}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onPress={() =>
                      void run({
                        action: "delete_playbook",
                        agentId: agentId!,
                        playbookId: playbook.id,
                      })
                    }
                  >
                    {t("Remove")}
                  </Button>
                </View>
              ))}
              {!playbooks.length && !draft ? (
                <Text style={styles.hint}>{t("No playbooks yet.")}</Text>
              ) : null}
              {draft ? (
                <View style={styles.form}>
                  <Text style={styles.label}>{t("Name")}</Text>
                  <FormTextInput
                    accessibilityLabel={t("Playbook name")}
                    initialValue={draft.name}
                    resetKey={draft.id ?? "new"}
                    maxLength={100}
                    onChangeText={(name) => setDraft({ ...draft, name })}
                  />
                  <Text style={styles.label}>{t("Trigger words")}</Text>
                  <FormTextInput
                    accessibilityLabel={t("Trigger words")}
                    initialValue={draft.triggers}
                    resetKey={draft.id ?? "new"}
                    maxLength={500}
                    placeholder={t("invoice, refund")}
                    onChangeText={(triggers) => setDraft({ ...draft, triggers })}
                  />
                  <Text style={styles.label}>{t("Instructions")}</Text>
                  <FormTextInput
                    accessibilityLabel={t("Playbook instructions")}
                    initialValue={draft.instructions}
                    resetKey={draft.id ?? "new"}
                    maxLength={8000}
                    multiline
                    style={styles.instructions}
                    onChangeText={(instructions) => setDraft({ ...draft, instructions })}
                  />
                  <View style={styles.actions}>
                    <Button variant="default" disabled={busy} onPress={save}>
                      {t("Save")}
                    </Button>
                    <Button variant="ghost" disabled={busy} onPress={() => setDraft(null)}>
                      {t("Cancel")}
                    </Button>
                  </View>
                </View>
              ) : (
                <View style={styles.actions}>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onPress={() => setDraft({ name: "", triggers: "", instructions: "" })}
                  >
                    {t("Add playbook")}
                  </Button>
                </View>
              )}
            </>
          )}
          {!!error && <Text style={styles.error}>{error}</Text>}
        </View>
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    gap: theme.spacing[3],
  },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  grow: { flex: 1, minWidth: 0 },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  form: { gap: theme.spacing[2] },
  instructions: { minHeight: 120 },
  actions: { flexDirection: "row", gap: theme.spacing[2] },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
