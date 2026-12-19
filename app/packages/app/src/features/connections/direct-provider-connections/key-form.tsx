import { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import type { DirectKeyProvider, DirectKeySource } from "@getpaseo/protocol/direct-key-sources";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { checksKeyCredentials, type KeySetupAgent } from "./key-sources";
import { OpenRouterRoutingSection } from "./open-router-routing-section";
import type { OpenRouterRoutingFormState } from "./open-router-routing-model";

interface KeyFormProps {
  initialProvider?: KeySetupAgent;
  sourceOptions: readonly DirectKeySource[];
  visibleSources: readonly DirectKeySource[];
  provider: DirectKeyProvider | null;
  editingId: string | null;
  pickerOpen: boolean;
  providerSearch: string;
  name: string;
  busy: boolean;
  error: string;
  unverified: boolean;
  unknownSave?: boolean;
  loading: boolean;
  sourcesLoaded: boolean;
  checking: boolean;
  canSave: boolean;
  onPickerToggle: () => void;
  onSearch: (value: string) => void;
  onSource: (value: DirectKeyProvider) => void;
  onName: (value: string) => void;
  onKey: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
  /** Present for an OpenRouter key; absent for every other provider. */
  openRouterRouting?: OpenRouterRoutingFormState | null;
  onOpenRouterRoutingChange?: (next: OpenRouterRoutingFormState) => void;
  openRouterRoutingError?: string | null;
}

function saveLabel(checking: boolean, editing: boolean, source: string | null): string {
  if (checking) return checksKeyCredentials(source ?? "") ? "Save and check key" : "Save key";
  return editing ? "Save changes" : "Save key";
}

function keyFieldRevision(unverified: boolean, editing: boolean): string {
  if (unverified) return "saved";
  if (editing) return "edit";
  return "draft";
}

function saveButtonLabel(
  unknownSave: boolean,
  checking: boolean,
  editing: boolean,
  source: string | null,
): string {
  if (unknownSave) return "Check save result";
  return saveLabel(checking, editing, source);
}

function KeyCheckNotice({
  focused,
  provider,
  unverified,
}: {
  focused: boolean;
  provider: string | null;
  unverified: boolean;
}) {
  if (!focused) return null;
  if (unverified)
    return (
      <Text accessibilityLiveRegion="polite" style={styles.muted}>
        Key saved, unverified. This source has no supported nonbillable credential check. A model
        list does not prove the key was accepted. This profile remains inactive.
        (PROVIDER_KEY_UNVERIFIED)
      </Text>
    );
  if (checksKeyCredentials(provider ?? "")) return null;
  return (
    <Text style={styles.muted}>
      This source has no supported nonbillable key check. A model list does not verify its key. The
      saved key will stay inactive until authentication can be verified.
    </Text>
  );
}

function KeySourceOption({
  source,
  onChoose,
}: {
  source: DirectKeySource;
  onChoose: KeyFormProps["onSource"];
}) {
  const choose = useCallback(() => onChoose(source.id), [source.id, onChoose]);
  const label = { pi: "Pi", opencode: "OpenCode", claude: "Claude", codex: "Codex" }[source.agent];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Select ${source.label}`}
      onPress={choose}
      style={styles.pickerOption}
    >
      <Text style={settingsStyles.rowTitle}>{source.label}</Text>
      <Text style={styles.muted}>Uses {label}</Text>
    </Pressable>
  );
}

function KeySourcePicker({
  visibleSources,
  loading,
  providerSearch,
  onSearch,
  onSource,
}: Pick<KeyFormProps, "visibleSources" | "loading" | "providerSearch" | "onSearch" | "onSource">) {
  return (
    <View style={styles.picker}>
      <Field label="Search providers">
        <FormTextInput
          initialValue={providerSearch}
          onChangeText={onSearch}
          placeholder="Search providers or Pi"
          autoCapitalize="none"
        />
      </Field>
      <ScrollView style={styles.pickerList} keyboardShouldPersistTaps="handled">
        {visibleSources.slice(0, 40).map((source) => (
          <KeySourceOption key={source.id} source={source} onChoose={onSource} />
        ))}
        {!visibleSources.length && !loading ? (
          <View style={styles.pickerOption}>
            <Text style={styles.muted}>No matching provider.</Text>
          </View>
        ) : null}
        {visibleSources.length > 40 ? (
          <Text style={styles.muted}>
            Showing 40 of {visibleSources.length}. Type to narrow the list.
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

function KeyFormRoutingField({
  routing,
  onChange,
  error,
  disabled,
}: {
  routing: OpenRouterRoutingFormState | null | undefined;
  onChange: ((next: OpenRouterRoutingFormState) => void) | undefined;
  error: string | null | undefined;
  disabled: boolean;
}) {
  if (!routing || !onChange) return null;
  return (
    <OpenRouterRoutingSection
      value={routing}
      onChange={onChange}
      error={error ?? null}
      disabled={disabled}
    />
  );
}

/** Presentation only: the Connections owner retains drafts, saves and host authority. */
export function KeyForm(props: KeyFormProps) {
  const {
    initialProvider,
    sourceOptions,
    provider,
    editingId,
    pickerOpen,
    name,
    busy,
    error,
    unverified,
    unknownSave,
    loading,
    sourcesLoaded,
    checking,
    canSave,
    onPickerToggle,
    onName,
    onKey,
    onSave,
    onCancel,
  } = props;
  const locked = busy || !!unknownSave;
  const pickerState = useMemo(() => ({ expanded: pickerOpen }), [pickerOpen]);
  return (
    <View style={styles.form}>
      {initialProvider && !loading && sourcesLoaded && !sourceOptions.length ? (
        <Text accessibilityRole="alert" style={styles.muted}>
          This computer does not support API keys for this agent. Update it or use agent sign-in.
        </Text>
      ) : null}
      {initialProvider && loading ? (
        <Text style={styles.muted}>Loading available key sources…</Text>
      ) : null}
      <Field label="Provider">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose provider"
          accessibilityState={pickerState}
          disabled={locked || !!editingId || (!!initialProvider && sourceOptions.length < 2)}
          onPress={onPickerToggle}
          style={styles.pickerButton}
        >
          <Text style={settingsStyles.rowTitle}>
            {sourceOptions.find((source) => source.id === provider)?.label ?? "Choose a provider"}
          </Text>
        </Pressable>
      </Field>
      {pickerOpen ? (
        <KeySourcePicker
          visibleSources={props.visibleSources}
          loading={loading}
          providerSearch={props.providerSearch}
          onSearch={props.onSearch}
          onSource={props.onSource}
        />
      ) : null}
      <Field label="Key name">
        <FormTextInput
          initialValue={name}
          onChangeText={onName}
          placeholder="For example, Work"
          editable={!locked}
        />
      </Field>
      <Field label="API key">
        <FormTextInput
          key={keyFieldRevision(unverified, !!editingId)}
          initialValue=""
          onChangeText={onKey}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          editable={!locked}
          placeholder={editingId ? "Leave blank to keep current key" : "Paste a key"}
        />
      </Field>
      <Text style={styles.muted}>Saved on this computer. The key will not appear here again.</Text>
      <KeyFormRoutingField
        routing={props.openRouterRouting}
        onChange={props.onOpenRouterRoutingChange}
        error={props.openRouterRoutingError}
        disabled={locked}
      />
      <KeyCheckNotice focused={!!initialProvider} provider={provider} unverified={unverified} />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button onPress={onSave} disabled={!canSave} loading={busy}>
        {saveButtonLabel(!!unknownSave && !busy, checking, !!editingId, provider)}
      </Button>
      {initialProvider ? (
        <Button variant="secondary" onPress={onCancel}>
          {unverified ? "Done" : "Cancel"}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { gap: theme.spacing[3], padding: theme.spacing[3] },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  pickerButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  picker: { gap: theme.spacing[2] },
  pickerList: { maxHeight: 220 },
  pickerOption: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
}));
