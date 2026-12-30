import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import Eye from "lucide-react-native/icons/eye";
import GitCompare from "lucide-react-native/icons/git-compare";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { AdaptiveTextInput } from "@/components/adaptive-text-input";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { AgentProfile } from "@getpaseo/protocol/messages";
import { MAX_CONFIGURATION_BYTES } from "./document";
import { ConfigurationForm, type ConfigurationTransport } from "./model";
import type { Choice, Conflict } from "./merge";

const HEADER = { title: "Shared agent profiles" };
const SNAP_POINTS = ["85%", "95%"];
async function copy(raw: string) {
  if (!(await Clipboard.setStringAsync(raw))) throw new Error("SHARED_CONFIGURATION_COPY_FAILED");
}
function describe(value: unknown) {
  return value === undefined ? "Deleted / not set" : JSON.stringify(value, null, 2);
}

function ConflictRow({
  conflict,
  choice,
  model,
  busy,
}: {
  conflict: Conflict;
  choice?: Choice;
  model: ConfigurationForm;
  busy: boolean;
}) {
  const local = useCallback(() => model.choose(conflict.id, "local"), [model, conflict.id]);
  const incoming = useCallback(() => model.choose(conflict.id, "incoming"), [model, conflict.id]);
  return (
    <View style={styles.conflict}>
      <Text style={styles.heading}>{conflict.label}</Text>
      <Text selectable style={styles.preview}>
        Base: {describe(conflict.base)}
      </Text>
      <Text selectable style={styles.preview}>
        Local: {describe(conflict.local)}
      </Text>
      <Text selectable style={styles.preview}>
        Incoming: {describe(conflict.incoming)}
      </Text>
      <View style={styles.choices}>
        <Button
          variant={choice === "local" ? "secondary" : "outline"}
          onPress={local}
          disabled={busy}
          testID={`shared-local-${conflict.id}`}
        >
          {choice === "local" ? "Selected: keep local" : "Keep local"}
        </Button>
        <Button
          variant={choice === "incoming" ? "secondary" : "outline"}
          onPress={incoming}
          disabled={busy}
          testID={`shared-incoming-${conflict.id}`}
        >
          {choice === "incoming" ? "Selected: use incoming" : "Use incoming"}
        </Button>
      </View>
    </View>
  );
}

export function SharedConfigurationSheet({
  profiles,
  transport,
  onClose,
}: {
  profiles: readonly AgentProfile[];
  transport: ConfigurationTransport | null;
  onClose: () => void;
}) {
  const [model] = useState(() => new ConfigurationForm(transport, copy));
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  useEffect(() => {
    model.activate();
    return () => model.close();
  }, [model]);
  useEffect(() => model.setTransport(transport), [model, transport]);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const deleted = useMemo(
    () =>
      state.review && state.snapshot
        ? state.snapshot.profiles
            .filter((profile) => !state.review!.profiles.some((next) => next.id === profile.id))
            .map((profile) => profile.name)
        : [],
    [state.review, state.snapshot],
  );
  const prepareExport = useCallback(() => model.prepareExport(profiles), [model, profiles]);
  const footer = useMemo(() => {
    if (state.review)
      return (
        <Button
          size={size}
          onPress={model.apply}
          disabled={state.busy || state.review.unresolved > 0 || state.saved}
          testID="shared-apply"
        >
          {state.saved ? "Saved to selected computer" : "Save reviewed profiles"}
        </Button>
      );
    if (state.preview)
      return (
        <Button
          size={size}
          onPress={model.exportPreview}
          disabled={state.busy}
          testID="shared-export"
        >
          {state.copied ? "Copied JSON" : "Export to clipboard"}
        </Button>
      );
    return undefined;
  }, [model, size, state.busy, state.review, state.saved, state.preview, state.copied]);
  return (
    <AdaptiveModalSheet
      webOverlay
      visible
      onClose={onClose}
      header={HEADER}
      snapPoints={SNAP_POINTS}
      desktopMaxWidth={720}
      desktopHeight="85%"
      footer={footer}
      testID="shared-configuration-sheet"
    >
      <View style={styles.body}>
        <Text style={styles.text}>
          Review portable profiles for the selected computer. Provider accounts, feature settings
          and plugins are excluded. Saving does not install software or start agents.
        </Text>
        <Text style={styles.heading}>Export</Text>
        <Text style={styles.text}>
          The JSON keeps a base snapshot. Edit its profiles array, retain base, then share it or
          check it into your repository. Review profile text for sensitive information before
          exporting.
        </Text>
        <Button
          size={size}
          variant="secondary"
          leftIcon={Eye}
          style={styles.action}
          onPress={prepareExport}
          disabled={state.busy}
          testID="shared-prepare-export"
        >
          Preview export
        </Button>
        <Text style={styles.heading}>Import and compare</Text>
        {!transport ? (
          <Text style={styles.text} testID="shared-unsupported">
            Reviewed imports require an owner connection and a newer host with atomic profile
            updates. Existing profile editing remains available.
          </Text>
        ) : null}
        <AdaptiveTextInput
          accessibilityLabel="Portable profile JSON"
          placeholder="Paste portable profile JSON"
          multiline
          initialValue={state.raw}
          onChangeText={model.setRaw}
          editable={!state.busy && !state.saved}
          maxLength={MAX_CONFIGURATION_BYTES + 1}
          style={styles.input}
          testID="shared-input"
        />
        <Button
          size={size}
          leftIcon={GitCompare}
          style={styles.action}
          onPress={model.reviewImport}
          disabled={!transport || !state.raw.trim() || state.busy || state.saved}
          testID="shared-review"
        >
          {state.busy ? "Working…" : "Review changes"}
        </Button>
        {state.error ? (
          <Text accessibilityRole="alert" style={styles.text} testID="shared-error">
            {state.error}
          </Text>
        ) : null}
        {state.review ? (
          <>
            <Text style={styles.heading}>{state.review.unresolved} unresolved conflicts</Text>
            <Text style={styles.text}>
              Compare base, local edits and incoming edits. Choose each conflict explicitly. The
              preview below includes deletions and final order. If the host changes, review again.
            </Text>
            <Text style={styles.text}>
              Profiles to remove: {deleted.length ? deleted.join(", ") : "None"}
            </Text>
            <Text style={styles.text}>
              Final order:{" "}
              {state.review.profiles.length
                ? state.review.profiles.map((profile) => profile.name).join(" → ")
                : "No profiles"}
            </Text>
            {state.review.conflicts.map((conflict) => (
              <ConflictRow
                key={conflict.id}
                conflict={conflict}
                choice={state.choices[conflict.id]}
                model={model}
                busy={state.busy || state.saved}
              />
            ))}
          </>
        ) : null}
        {state.preview ? (
          <>
            <Text style={styles.heading}>
              {state.review ? "Reviewed result" : "Portable JSON preview"}
            </Text>
            <Text selectable style={styles.preview} testID="shared-preview">
              {state.preview}
            </Text>
          </>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { padding: theme.spacing[4], gap: theme.spacing[3] },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.base, fontWeight: "600" },
  input: {
    minHeight: 140,
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
  },
  preview: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  action: { alignSelf: "flex-start" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  conflict: {
    gap: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
  },
}));
