// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AppearanceText as Text } from "@/appearance/text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  SYNTAX_THEME_OPTIONS,
  type SyntaxThemeId,
  type SyntaxThemeOption,
} from "@getpaseo/highlight";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SettingsCard, SettingsSelect, SettingsSwitch } from "@/components/settings";
import { ThemePicker } from "@/appearance/theme-picker";
import { AgentTelemetrySetting } from "@/features/agent-session/agent-telemetry";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import {
  buildFontFamilyOptions,
  fontPreviewFamily,
  matchFontFamilyOptionId,
  resolveFontFamilyLabel,
  type FontFamilyKind,
  type FontFamilyOption,
} from "@/typography";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EditingTextInput, type EditingTextInputHandle } from "@/components/ui/text-input";
import {
  MAX_CODE_FONT_SIZE,
  MAX_CONTENT_FONT_SIZE,
  MAX_UI_BASE_FONT_SIZE,
  MIN_CODE_FONT_SIZE,
  MIN_CONTENT_FONT_SIZE,
  MIN_UI_BASE_FONT_SIZE,
  parseClampedFontSize,
  useAppSettings,
  type AppSettings,
  type ComposerIndicatorMode,
  type ContentWidthPreset,
} from "@/hooks/use-settings";
import { DEFAULT_MONO_FONT_STACK, DEFAULT_UI_FONT_STACK } from "@/styles/theme";
import { isNative } from "@/constants/platform";
import { settingsStyles } from "@/styles/settings";
import { AppearancePreview } from "./appearance-preview";

// Subscribe the input leaf to numeric theme changes without resetting its editing state.
const TextInput = withUnistyles(EditingTextInput, (theme) => {
  void theme.fontSize;
  return {};
});

// Platform default stacks can be the bare native tokens ("normal"/"monospace");
// those read as a bug, so show a human label in the placeholder instead.
const BARE_DEFAULT_STACKS: ReadonlySet<string> = new Set(["normal", "monospace"]);

function resolveDefaultStackPlaceholder(t: TFunction, stack: string): string {
  return BARE_DEFAULT_STACKS.has(stack) ? t("settings.appearance.fonts.systemDefault") : stack;
}

// Local size string (digits only) -> preview override number. Empty/invalid
// yields undefined so the preview falls back to the committed theme value.
function sizeDraftToOverride(value: string): number | undefined {
  if (value.length === 0) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

// ---------------------------------------------------------------------------
// Fonts: family dropdowns and numeric size fields (commit on blur/submit)
// ---------------------------------------------------------------------------

interface FontFamilyRowProps {
  title: string;
  hint: string;
  placeholder: string;
  value: string;
  withBorder: boolean;
  onCommit: (value: string) => void;
  kind: FontFamilyKind;
  systemLabel: string;
}

function FontFamilyRow({
  title,
  hint,
  placeholder,
  value,
  withBorder,
  onCommit,
  kind,
  systemLabel,
}: FontFamilyRowProps) {
  const familyOptions = useMemo(
    () => buildFontFamilyOptions(kind, systemLabel),
    [kind, systemLabel],
  );
  const pickerOptions = useMemo<SelectFieldOption<FontFamilyOption>[]>(
    () =>
      familyOptions.map((option) => ({
        id: option.id,
        value: option,
        label: option.label,
      })),
    [familyOptions],
  );
  const selectedOptionId = matchFontFamilyOptionId(familyOptions, value);
  const selectedDisplay = useMemo(
    () => ({ label: resolveFontFamilyLabel(familyOptions, value) || systemLabel }),
    [familyOptions, systemLabel, value],
  );
  const handlePick = useCallback(
    (option: FontFamilyOption) => {
      onCommit(option.value);
    },
    [onCommit],
  );
  const renderPreview = useCallback(
    ({
      option,
      selected,
      onPress,
    }: {
      option: SelectFieldOption<FontFamilyOption>;
      selected: boolean;
      onPress: () => void;
    }) => (
      <Pressable
        key={option.id}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        onPress={onPress}
        style={styles.fontOption}
      >
        <Text style={[styles.fontOptionLabel, { fontFamily: fontPreviewFamily(option.value) }]}>
          {option.label}
        </Text>
      </Pressable>
    ),
    [],
  );

  return (
    <View style={withBorder ? styles.rowWithBorder : settingsStyles.row}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{title}</Text>
        <Text style={settingsStyles.rowHint}>{hint}</Text>
      </View>
      <View style={styles.fontFamilyControls}>
        <SelectField
          label={title}
          value={pickerOptions.find((option) => option.id === selectedOptionId)?.value ?? null}
          selectedDisplay={selectedDisplay}
          options={pickerOptions}
          onChange={handlePick}
          placeholder={placeholder}
          emptyText={placeholder}
          getValueKey={(option) => option.id}
          renderOption={renderPreview}
          searchable
          size="sm"
          testID={`font-family-picker-${kind}`}
        />
      </View>
    </View>
  );
}

interface FontSizeRowProps {
  title: string;
  hint: string;
  accessibilityLabel: string;
  draft: string;
  withBorder?: boolean;
  onChangeDraft: (value: string) => void;
  onCommit: () => string;
}

function FontSizeRow({
  title,
  hint,
  accessibilityLabel,
  draft,
  withBorder = true,
  onChangeDraft,
  onCommit,
}: FontSizeRowProps) {
  const inputRef = useRef<EditingTextInputHandle>(null);
  const handleCommit = useCallback(() => {
    const committed = onCommit();
    inputRef.current?.replaceText(committed);
  }, [onCommit]);

  return (
    <View style={withBorder ? styles.rowWithBorder : settingsStyles.row}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{title}</Text>
        <Text style={settingsStyles.rowHint}>{hint}</Text>
      </View>
      <View style={styles.sizeField}>
        <TextInput
          ref={inputRef}
          initialValue={draft}
          onChangeText={onChangeDraft}
          onBlur={handleCommit}
          onSubmitEditing={handleCommit}
          keyboardType="number-pad"
          inputMode="numeric"
          selectTextOnFocus
          style={styles.sizeInput}
          accessibilityLabel={accessibilityLabel}
        />
        <Text style={styles.unit}>px</Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Content width: numeric field (commit on blur/submit) + reset to the default
// ---------------------------------------------------------------------------

const COMPOSER_INDICATOR_MODES: readonly ComposerIndicatorMode[] = [
  "context-and-usage",
  "context",
  "usage",
];

function ComposerIndicatorRow({
  value,
  onChange,
}: {
  value: ComposerIndicatorMode;
  onChange: (value: ComposerIndicatorMode) => void;
}) {
  const { t } = useTranslation();
  const options = useMemo(
    () =>
      COMPOSER_INDICATOR_MODES.map((mode) => ({
        value: mode,
        label: t(`settings.appearance.composerIndicator.options.${mode}`),
      })),
    [t],
  );
  return (
    <SettingsSelect
      label={t("settings.appearance.composerIndicator.label")}
      hint={t(`settings.appearance.composerIndicator.descriptions.${value}`)}
      value={value}
      options={options}
      onValueChange={onChange}
    />
  );
}

function ContentWidthRow({
  value,
  onChange,
}: {
  value: AppSettings["contentWidth"];
  onChange: (value: ContentWidthPreset) => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={settingsStyles.row}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("settings.appearance.layout.contentWidth")}</Text>
        <Text style={settingsStyles.rowHint}>
          {typeof value === "number"
            ? t("settings.appearance.layout.contentWidthCustom", { width: value })
            : t("settings.appearance.layout.contentWidthHint")}
        </Text>
      </View>
      <SegmentedControl<ContentWidthPreset>
        testID="content-width-options"
        wrap
        style={styles.contentWidthOptions}
        value={typeof value === "number" ? null : value}
        onValueChange={onChange}
        options={[
          { value: "default", label: t("settings.appearance.layout.contentWidthDefault") },
          { value: "wide", label: t("settings.appearance.layout.contentWidthWide") },
          { value: "full", label: t("settings.appearance.layout.contentWidthFull") },
        ]}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Syntax highlight theme picker (commits immediately). It is the last row of the
// Fonts card, so it always carries a top border.
// ---------------------------------------------------------------------------

function syntaxLabelForId(id: SyntaxThemeId): string {
  const option = SYNTAX_THEME_OPTIONS.find((entry) => entry.id === id);
  return option ? option.label : id;
}

interface SyntaxMenuItemProps {
  option: SyntaxThemeOption;
  selected: boolean;
  onChange: (id: SyntaxThemeId) => void;
}

function SyntaxMenuItem({ option, selected, onChange }: SyntaxMenuItemProps) {
  const handleSelect = useCallback(() => {
    onChange(option.id);
  }, [onChange, option.id]);
  return (
    <DropdownMenuItem selected={selected} onSelect={handleSelect}>
      {option.label}
    </DropdownMenuItem>
  );
}

interface SyntaxRowProps {
  value: SyntaxThemeId;
  onChange: (id: SyntaxThemeId) => void;
}

function SyntaxRow({ value, onChange }: SyntaxRowProps) {
  const { t } = useTranslation();
  const selectedLabel = syntaxLabelForId(value);
  return (
    <View style={styles.rowWithBorder}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>
          {t("settings.appearance.syntax.highlightTheme")}
        </Text>
        <Text style={settingsStyles.rowHint}>
          {t("settings.appearance.syntax.highlightThemeHint")}
        </Text>
      </View>
      <DropdownMenu>
        <DropdownTrigger
          accessibilityLabel={t("settings.appearance.syntax.highlightThemeAccessibility", {
            value: selectedLabel,
          })}
        >
          {selectedLabel}
        </DropdownTrigger>
        <DropdownMenuContent side="bottom" align="end" width={200}>
          {SYNTAX_THEME_OPTIONS.map((option) => (
            <SyntaxMenuItem
              key={option.id}
              option={option}
              selected={value === option.id}
              onChange={onChange}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function AppearanceSection() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useAppSettings();
  const showInterfaceFontFamilyRow = !isNative;
  const uiFontPlaceholder = resolveDefaultStackPlaceholder(t, DEFAULT_UI_FONT_STACK);
  const monoFontPlaceholder = resolveDefaultStackPlaceholder(t, DEFAULT_MONO_FONT_STACK);

  const [uiBaseSizeDraft, setUiBaseSizeDraft] = useState(String(settings.uiBaseFontSize));
  const [contentSizeDraft, setContentSizeDraft] = useState(String(settings.contentFontSize));
  const [codeSizeDraft, setCodeSizeDraft] = useState(String(settings.codeFontSize));

  // Resync numeric drafts when the committed value changes elsewhere.
  useEffect(() => {
    setUiBaseSizeDraft(String(settings.uiBaseFontSize));
  }, [settings.uiBaseFontSize]);
  useEffect(() => {
    setContentSizeDraft(String(settings.contentFontSize));
  }, [settings.contentFontSize]);
  useEffect(() => {
    setCodeSizeDraft(String(settings.codeFontSize));
  }, [settings.codeFontSize]);

  const handleComposerIndicatorChange = useCallback(
    (composerIndicatorMode: ComposerIndicatorMode) => {
      void updateSettings({ composerIndicatorMode });
    },
    [updateSettings],
  );
  const handleShowSendBehaviorControlsChange = useCallback(
    (showSendBehaviorControls: boolean) => {
      void updateSettings({ showSendBehaviorControls });
    },
    [updateSettings],
  );
  const handleContentWidthChange = useCallback(
    (contentWidth: ContentWidthPreset) => {
      void updateSettings({ contentWidth });
    },
    [updateSettings],
  );

  const handleSyntaxThemeChange = useCallback(
    (syntaxTheme: SyntaxThemeId) => {
      void updateSettings({ syntaxTheme });
    },
    [updateSettings],
  );

  const commitUiFontFamily = useCallback(
    (uiFontFamily: string) => {
      if (uiFontFamily !== settings.uiFontFamily) {
        void updateSettings({ uiFontFamily });
      }
    },
    [settings.uiFontFamily, updateSettings],
  );

  const commitMonoFontFamily = useCallback(
    (monoFontFamily: string) => {
      if (monoFontFamily !== settings.monoFontFamily) {
        void updateSettings({ monoFontFamily });
      }
    },
    [settings.monoFontFamily, updateSettings],
  );

  const handleUiBaseSizeChange = useCallback((value: string) => {
    setUiBaseSizeDraft(value.replace(/[^\d]/g, ""));
  }, []);

  const handleCodeSizeChange = useCallback((value: string) => {
    setCodeSizeDraft(value.replace(/[^\d]/g, ""));
  }, []);

  const handleContentSizeChange = useCallback((value: string) => {
    setContentSizeDraft(value.replace(/[^\d]/g, ""));
  }, []);

  const commitUiBaseSize = useCallback(() => {
    const parsed = parseClampedFontSize(uiBaseSizeDraft, {
      min: MIN_UI_BASE_FONT_SIZE,
      max: MAX_UI_BASE_FONT_SIZE,
    });
    const next = parsed ?? settings.uiBaseFontSize;
    setUiBaseSizeDraft(String(next));
    if (next !== settings.uiBaseFontSize) {
      void updateSettings({ uiBaseFontSize: next });
    }
    return String(next);
  }, [settings.uiBaseFontSize, uiBaseSizeDraft, updateSettings]);

  const commitCodeSize = useCallback(() => {
    const parsed = parseClampedFontSize(codeSizeDraft, {
      min: MIN_CODE_FONT_SIZE,
      max: MAX_CODE_FONT_SIZE,
    });
    const next = parsed ?? settings.codeFontSize;
    setCodeSizeDraft(String(next));
    if (next !== settings.codeFontSize) {
      void updateSettings({ codeFontSize: next });
    }
    return String(next);
  }, [codeSizeDraft, settings.codeFontSize, updateSettings]);

  const commitContentSize = useCallback(() => {
    const parsed = parseClampedFontSize(contentSizeDraft, {
      min: MIN_CONTENT_FONT_SIZE,
      max: MAX_CONTENT_FONT_SIZE,
    });
    const next = parsed ?? settings.contentFontSize;
    setContentSizeDraft(String(next));
    if (next !== settings.contentFontSize) {
      void updateSettings({ contentFontSize: next });
    }
    return String(next);
  }, [contentSizeDraft, settings.contentFontSize, updateSettings]);

  // Live-while-typing: the in-progress drafts drive the preview without
  // committing to the global theme. Empty/invalid fields fall back to the
  // theme value inside the preview.
  const previewOverrides = useMemo(
    () => ({
      contentFontSize: sizeDraftToOverride(contentSizeDraft),
      monoFontFamily: settings.monoFontFamily,
      codeFontSize: sizeDraftToOverride(codeSizeDraft),
    }),
    [codeSizeDraft, contentSizeDraft, settings.monoFontFamily],
  );

  return (
    <View>
      <SettingsSection title={t("settings.appearance.theme.title")}>
        <View style={[settingsStyles.card, styles.themeCard]}>
          <ThemePicker />
        </View>
      </SettingsSection>
      <SettingsSection
        title={t("settings.appearance.composerIndicator.title")}
        testID="settings-appearance-indicator"
      >
        <SettingsCard>
          <ComposerIndicatorRow
            value={settings.composerIndicatorMode}
            onChange={handleComposerIndicatorChange}
          />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection
        title={t("settings.appearance.sendBehavior.title")}
        testID="settings-appearance-send-behavior"
      >
        <SettingsCard>
          <SettingsSwitch
            testID="appearance-send-behavior-controls"
            label={t("settings.appearance.sendBehavior.label")}
            hint={t("settings.appearance.sendBehavior.hint")}
            value={settings.showSendBehaviorControls}
            onValueChange={handleShowSendBehaviorControlsChange}
          />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t("settings.appearance.layout.title")}>
        <View style={settingsStyles.card}>
          <ContentWidthRow value={settings.contentWidth} onChange={handleContentWidthChange} />
          <AgentTelemetrySetting />
        </View>
      </SettingsSection>
      {/* Fonts stays last: the live preview below it reflects every font and syntax control. */}
      <SettingsSection title={t("settings.appearance.fonts.title")}>
        <View style={settingsStyles.card}>
          {showInterfaceFontFamilyRow ? (
            <FontFamilyRow
              title={t("settings.appearance.fonts.interfaceFont")}
              hint={t("settings.appearance.fonts.interfaceFontHint")}
              placeholder={uiFontPlaceholder}
              value={settings.uiFontFamily}
              withBorder={false}
              onCommit={commitUiFontFamily}
              kind="interface"
              systemLabel={t("settings.appearance.fonts.systemDefault")}
            />
          ) : null}
          <FontSizeRow
            title={t("settings.appearance.fonts.interfaceSize")}
            hint={t("settings.appearance.fonts.interfaceSizeHint")}
            accessibilityLabel={t("settings.appearance.fonts.interfaceSizeAccessibility")}
            draft={uiBaseSizeDraft}
            withBorder={showInterfaceFontFamilyRow}
            onChangeDraft={handleUiBaseSizeChange}
            onCommit={commitUiBaseSize}
          />
          <FontSizeRow
            title={t("settings.appearance.fonts.contentSize")}
            hint={t("settings.appearance.fonts.contentSizeHint")}
            accessibilityLabel={t("settings.appearance.fonts.contentSizeAccessibility")}
            draft={contentSizeDraft}
            onChangeDraft={handleContentSizeChange}
            onCommit={commitContentSize}
          />
          <FontFamilyRow
            title={t("settings.appearance.fonts.codeFont")}
            hint={t("settings.appearance.fonts.codeFontHint")}
            placeholder={monoFontPlaceholder}
            value={settings.monoFontFamily}
            withBorder
            onCommit={commitMonoFontFamily}
            kind="code"
            systemLabel={t("settings.appearance.fonts.systemDefault")}
          />
          <FontSizeRow
            title={t("settings.appearance.fonts.codeSize")}
            hint={t("settings.appearance.fonts.codeSizeHint")}
            accessibilityLabel={t("settings.appearance.fonts.codeSizeAccessibility")}
            draft={codeSizeDraft}
            onChangeDraft={handleCodeSizeChange}
            onCommit={commitCodeSize}
          />
        </View>
      </SettingsSection>
      <SettingsSection title={t("settings.appearance.syntax.title")}>
        <View style={settingsStyles.card}>
          <SyntaxRow value={settings.syntaxTheme} onChange={handleSyntaxThemeChange} />
        </View>
        <View style={styles.preview}>
          <AppearancePreview overrides={previewOverrides} />
        </View>
      </SettingsSection>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  preview: {
    marginTop: theme.spacing[4],
  },
  rowWithBorder: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: theme.spacing[4],
    paddingHorizontal: theme.spacing[4],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  themeCard: {
    padding: theme.spacing[3],
  },
  fontFamilyControls: {
    flexGrow: 1,
    flexShrink: 1,
    maxWidth: 280,
    gap: theme.spacing[2],
  },
  fontOption: {
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
  },
  fontOptionLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  sizeField: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  sizeInput: {
    width: 64,
    minHeight: 36,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    textAlign: "right",
  },
  contentWidthOptions: {
    maxWidth: "60%",
    justifyContent: "flex-end",
  },
  unit: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
}));
