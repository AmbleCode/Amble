import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { SongLearningProposal } from "@getpaseo/protocol/song-knowledge";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { BotsKnowledgeTarget } from "./model";
import type { BotsLearningPanelPorts } from "./learning";
import { createBotsSkillPublication } from "./skill-publication-model";
import { styles } from "./styles";
import { PublishedSkillEffectiveness } from "@/features/agent-learning/skill-effectiveness";
import {
  HostConfigurationPreflight,
  type ConfigurationSnapshot,
} from "@/features/safety/configuration-preflight";
const publicationStyles = StyleSheet.create((theme) => ({
  footer: {
    // The sheet footer is a row; without flex the action row sizes to its content and cannot wrap.
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
}));

export function BotsSkillPublication({
  proposal,
  target,
  ports,
  disabled,
  notify,
}: {
  proposal: SongLearningProposal;
  target: BotsKnowledgeTarget;
  disabled: boolean;
  ports: {
    learning?: BotsLearningPanelPorts;
    confirm(input: { title: string; message: string; confirmLabel: string }): Promise<boolean>;
  };
  notify(message: string): void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const latest = useRef({ ports, disabled, target, open });
  latest.current = { ports, disabled, target, open };
  const key = JSON.stringify([
    target.serverId,
    target.workspaceId,
    target.agentId,
    target.draftId,
    target.dotId,
    proposal.id,
    proposal.digest,
  ]);
  const currentKey = useRef(key);
  currentKey.current = key;
  const models = useRef(new Map<string, ReturnType<typeof createBotsSkillPublication>>());
  const model = useMemo(() => {
    const existing = models.current.get(key);
    if (existing) return existing;
    const next = createBotsSkillPublication(
      { agentId: target.agentId, proposalId: proposal.id, proposalDigest: proposal.digest },
      {
        request: (request) => {
          const learning = latest.current.ports.learning;
          if (!learning || currentKey.current !== key)
            return Promise.reject(Error("SONG_LEARNING_DENIED"));
          return learning.request(target.serverId, request);
        },
        isCurrent: () =>
          currentKey.current === key && !latest.current.disabled && latest.current.open,
      },
    );
    models.current.set(key, next);
    return next;
  }, [key, proposal.id, proposal.digest, target.agentId, target.serverId]);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const preflightSelection = useMemo(
    () => ({ kind: "skill" as const, id: proposal.id }),
    [proposal.id],
  );
  const preflightDraft = useMemo<ConfigurationSnapshot | undefined>(
    () =>
      state.preview
        ? {
            kind: "skill",
            source: "explicit-reviewed-publication",
            version: state.preview.bundleDigest,
            files: state.preview.files.map((file) => ({ path: file.path, content: file.content })),
            inventoryComplete: true,
          }
        : undefined,
    [state.preview],
  );
  useEffect(() => {
    setOpen(false);
  }, [key]);
  useEffect(
    () => () => {
      latest.current = { ...latest.current, disabled: true };
    },
    [],
  );
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => {
    if (!model.getSnapshot().busy) setOpen(false);
  }, [model]);
  const edit = useCallback((text: string) => model.edit(text), [model]);
  const preview = useCallback(() => {
    void model.preview();
  }, [model]);
  const publish = useCallback(async () => {
    const reviewed = model.getSnapshot().preview;
    if (!reviewed || model.getSnapshot().busy) return;
    if (
      !(await ports.confirm({
        title: t("Publish reviewed skill bundle?"),
        message: t(
          "Publish exactly the file paths, text and digests shown here for this specialist. Only conversations with published-skill delivery enabled can read them. File text does not install or execute anything.",
        ),
        confirmLabel: t("Publish reviewed bundle"),
      }))
    )
      return;
    const result = await model.publish(reviewed);
    if (result && currentKey.current === key)
      notify(
        result.withdrawn
          ? t(
              "This publication was withdrawn. Create a new reviewed proposal to publish another version.",
            )
          : t("Skill bundle published. Refresh learning setup to see its immutable version."),
      );
  }, [model, ports, t, notify, key]);
  const header = useMemo(() => ({ title: t("Review specialist skill files") }), [t]);
  const footer = useMemo(
    () => (
      <View style={publicationStyles.footer}>
        <Button variant="outline" size="sm" disabled={state.busy} onPress={close}>
          {t("Close")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={state.busy || !!state.published}
          onPress={preview}
        >
          {t("Review publication files")}
        </Button>
        <Button disabled={state.busy || !state.preview || !!state.published} onPress={publish}>
          {t("Publish reviewed bundle")}
        </Button>
      </View>
    ),
    [state.busy, state.preview, state.published, close, preview, publish, t],
  );
  return (
    <>
      <Button
        variant="outline"
        disabled={disabled || !ports.learning?.supports(target.serverId)}
        onPress={show}
      >
        {t("Publish reviewed skill")}
      </Button>
      <AdaptiveModalSheet
        visible={open && !disabled}
        onClose={close}
        header={header}
        footer={footer}
      >
        <View style={styles.root}>
          <Text style={styles.text}>
            {t(
              "SKILL.md comes from the approved proposal. Optional companion files are UTF-8 text: at most eight files, 24,000 bytes each and 64 KiB for the whole bundle. Use portable relative paths. Binary files are unavailable.",
            )}
          </Text>
          <Field label={t("Optional companion files (JSON)")}>
            <FormTextInput
              accessibilityLabel={t("Optional companion files (JSON)")}
              multiline
              initialValue={state.draft}
              resetKey={key}
              onChangeText={edit}
              editable={!state.busy && !state.published}
              placeholder={'[{"path":"references/guide.md","content":"Reviewed guide text"}]'}
            />
          </Field>
          {state.preview?.files.map((file) => (
            <View key={file.path} style={styles.record}>
              <Text selectable style={styles.text}>
                {file.path}
              </Text>
              <Text selectable style={styles.muted}>
                {file.digest}
              </Text>
              <Text selectable style={styles.text}>
                {file.content || t("Empty text file")}
              </Text>
            </View>
          ))}
          {state.preview && (
            <Text selectable style={styles.muted}>
              {t("Bundle digest")}: {state.preview.bundleDigest}
            </Text>
          )}
          {preflightDraft && (
            <HostConfigurationPreflight
              serverId={target.serverId}
              selection={preflightSelection}
              draft={preflightDraft}
              active={open && !disabled && !state.busy}
            />
          )}
          {state.busy && (
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              {t("Checking the exact reviewed publication…")}
            </Text>
          )}
          {state.error && (
            <Text accessibilityRole="alert" style={styles.muted}>
              {t(
                "Publication was not confirmed. Your companion draft is preserved. Refresh the review after an edit, or retry the same reviewed bundle after a connection failure.",
              )}{" "}
              ({state.error})
            </Text>
          )}
          {state.published && (
            <Text accessibilityLiveRegion="polite" style={styles.text}>
              {state.published.withdrawn
                ? t("Withdrawn version retained; delivery is denied.")
                : t("Published. This exact bundle is immutable.")}
            </Text>
          )}
          {state.published && (
            <PublishedSkillEffectiveness
              serverId={target.serverId}
              workspaceId={target.workspaceId}
              skill={state.published}
              active={open && !disabled && !state.busy}
            />
          )}
        </View>
      </AdaptiveModalSheet>
    </>
  );
}
