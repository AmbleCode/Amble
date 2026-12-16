// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { BuiltInToolsSection } from "./built-in-tools-section";
import { AppearanceText as Text } from "@/appearance/text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  SYNTAX_THEME_OPTIONS,
  type SyntaxThemeId,
  type SyntaxThemeOption,
} from "@getpaseo/highlight";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SettingsCard, SettingsSelect } from "@/components/settings";
import { ThemePicker } from "@/appearance/theme-picker";
import { AppBackgroundSection } from "@/features/navigation/app-background/section";
import { AgentTelemetrySetting } from "@/features/agent-session/agent-telemetry";

import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import {
  buildFontFamilyOptions,
  buildFontSizeOptions,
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
  sanitizeFontFamily,
  useAppSettings,
  type AppSettings,
  type ComposerIndicatorMode,
  type ComposerPillsPosition,
  type ContentWidthPreset,
} from "@/hooks/use-settings";
import { DEFAULT_MONO_FONT_STACK, DEFAULT_UI_FONT_STACK } from "@/styles/theme";
import { isNative } from "@/constants/platform";
import { settingsStyles } from "@/styles/settings";
import { useIsCompactFormFactor } from "@/constants/layout";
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
// Fonts: family text fields + numeric size fields (commit on blur/submit)
// ---------------------------------------------------------------------------

interface FontFamilyRowProps {
  title: string;
  hint: string;
  accessibilityLabel: string;
  placeholder: string;
  value: string;
  draft: string;
  withBorder: boolean;
  onChangeDraft: (value: string) => void;
  onCommit: (value: string) => string;
  /** Offers the common families for this kind as a picker above the free-text field. */
  kind?: FontFamilyKind;
  systemLabel?: string;
  /** Anchor for the row; its picker trigger is `<testID>-trigger`. */
  testID: string;
}

/** A font row stacks its controls under the title and hint on narrow screens. */
function useFontRowStyle(withBorder: boolean) {
  const isCompact = useIsCompactFormFactor();
  const base = withBorder ? styles.rowWithBorder : settingsStyles.row;
  return {
    row: isCompact ? [base, styles.rowStacked] : base,
    content: isCompact
      ? [settingsStyles.rowContent, styles.rowContentStacked]
      : settingsStyles.rowContent,
  };
}

function FontFamilyRow({
  title,
  hint,
  accessibilityLabel,
  placeholder,
  value,
  draft,
  withBorder,
  onChangeDraft,
  onCommit,
  kind,
  systemLabel = "",
  testID,
}: FontFamilyRowProps) {
  const rowStyle = useFontRowStyle(withBorder);
  const inputRef = useRef<EditingTextInputHandle>(null);
  const handleCommit = useCallback(() => {
    const committed = onCommit(draft);
    inputRef.current?.replaceText(committed);
  }, [draft, onCommit]);

  const familyOptions = useMemo<FontFamilyOption[]>(
    () => (kind ? buildFontFamilyOptions(kind, systemLabel) : []),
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
    () => (kind ? { label: resolveFontFamilyLabel(familyOptions, value) || systemLabel } : null),
    [familyOptions, kind, systemLabel, value],
  );
  const handlePick = useCallback(
    (option: FontFamilyOption) => {
      onChangeDraft(option.value);
      const committed = onCommit(option.value);
      inputRef.current?.replaceText(committed);
    },
    [onChangeDraft, onCommit],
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

  // Resync from the committed value when it changes elsewhere.
  useEffect(() => {
    onChangeDraft(value);
    inputRef.current?.replaceText(value);
    // Only resync on external value changes, not on local keystrokes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <View testID={testID} style={rowStyle.row}>
      <View style={rowStyle.content}>
        <Text style={settingsStyles.rowTitle}>{title}</Text>
        <Text style={settingsStyles.rowHint}>{hint}</Text>
      </View>
      <View style={styles.fontFamilyControls}>
        {kind ? (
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
            field={false}
            testID={`font-family-picker-${kind}`}
            triggerTestID={`${testID}-trigger`}
          />
        ) : null}
        <TextInput
          ref={inputRef}
          initialValue={draft}
          onChangeText={onChangeDraft}
          onBlur={handleCommit}
          onSubmitEditing={handleCommit}
          placeholder={placeholder}
          placeholderTextColor={styles.placeholderColor.color}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          style={styles.fontFamilyInput}
          accessibilityLabel={accessibilityLabel}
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
  min: number;
  max: number;
  onPick: (value: number) => void;
  /** Anchor for the row; its picker trigger is `<testID>-trigger`. */
  testID: string;
}

function FontSizeRow({
  title,
  hint,
  accessibilityLabel,
  draft,
  withBorder = true,
  onChangeDraft,
  onCommit,
  min,
  max,
  onPick,
  testID,
}: FontSizeRowProps) {
  const rowStyle = useFontRowStyle(withBorder);
  const inputRef = useRef<EditingTextInputHandle>(null);
  const handleCommit = useCallback(() => {
    const committed = onCommit();
    inputRef.current?.replaceText(committed);
  }, [onCommit]);
  const sizeOptions = useMemo<SelectFieldOption<number>[]>(
    () =>
      buildFontSizeOptions(min, max).map((option) => ({
        id: option.id,
        value: option.value,
        label: option.label,
      })),
    [min, max],
  );
  const picked = draft.length > 0 ? Number.parseInt(draft, 10) : null;
  const pickedDisplay = useMemo(
    () => (picked === null ? null : { label: `${picked} px` }),
    [picked],
  );
  const handlePick = useCallback(
    (size: number) => {
      onChangeDraft(String(size));
      onPick(size);
      inputRef.current?.replaceText(String(size));
    },
    [onChangeDraft, onPick],
  );

  return (
    <View testID={testID} style={rowStyle.row}>
      <View style={rowStyle.content}>
        <Text style={settingsStyles.rowTitle}>{title}</Text>
        <Text style={settingsStyles.rowHint}>{hint}</Text>
      </View>
      <View style={styles.sizeField}>
        <SelectField
          label={title}
          value={picked}
          selectedDisplay={pickedDisplay}
          options={sizeOptions}
          onChange={handlePick}
          placeholder={title}
          emptyText={title}
          searchable
          size="sm"
          field={false}
          triggerTestID={`${testID}-trigger`}
        />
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

function PillsPositionRow({
  value,
  onChange,
}: {
  value: ComposerPillsPosition;
  onChange: (value: ComposerPillsPosition) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.contentWidthRow} testID="settings-appearance-pills-position">
      <View>
        <Text style={settingsStyles.rowTitle}>{t("settings.appearance.layout.pillsPosition")}</Text>
        <Text style={settingsStyles.rowHint}>
          {t("settings.appearance.layout.pillsPositionHint")}
        </Text>
      </View>
      <SegmentedControl<ComposerPillsPosition>
        testID="pills-position-options"
        value={value}
        onValueChange={onChange}
        options={[
          { value: "bottom", label: t("settings.appearance.layout.pillsPositionBottom") },
          { value: "top", label: t("settings.appearance.layout.pillsPositionTop") },
        ]}
      />
    </View>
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
    <View style={styles.contentWidthRow}>
      <View>
        <Text style={settingsStyles.rowTitle}>{t("settings.appearance.layout.contentWidth")}</Text>
        <Text style={settingsStyles.rowHint}>
          {typeof value === "number"
            ? t("settings.appearance.layout.contentWidthCustom", { width: value })
            : t("settings.appearance.layout.contentWidthHint")}
        </Text>
      </View>
      <SegmentedControl<ContentWidthPreset>
        testID="content-width-options"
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

  const [uiFontDraft, setUiFontDraft] = useState(settings.uiFontFamily);
  const [monoFontDraft, setMonoFontDraft] = useState(settings.monoFontFamily);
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
  const handlePillsPositionChange = useCallback(
    (composerPillsPosition: ComposerPillsPosition) => {
      void updateSettings({ composerPillsPosition });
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
    (value: string) => {
      const sanitized = sanitizeFontFamily(value);
      if (sanitized === null) {
        setUiFontDraft(settings.uiFontFamily);
        return settings.uiFontFamily;
      }
      setUiFontDraft(sanitized);
      if (sanitized !== settings.uiFontFamily) {
        void updateSettings({ uiFontFamily: sanitized });
      }
      return sanitized;
    },
    [settings.uiFontFamily, updateSettings],
  );

  const commitMonoFontFamily = useCallback(
    (value: string) => {
      const sanitized = sanitizeFontFamily(value);
      if (sanitized === null) {
        setMonoFontDraft(settings.monoFontFamily);
        return settings.monoFontFamily;
      }
      setMonoFontDraft(sanitized);
      if (sanitized !== settings.monoFontFamily) {
        void updateSettings({ monoFontFamily: sanitized });
      }
      return sanitized;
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

  const pickUiBaseSize = useCallback(
    (uiBaseFontSize: number) => void updateSettings({ uiBaseFontSize }),
    [updateSettings],
  );
  const pickContentSize = useCallback(
    (contentFontSize: number) => void updateSettings({ contentFontSize }),
    [updateSettings],
  );
  const pickCodeSize = useCallback(
    (codeFontSize: number) => void updateSettings({ codeFontSize }),
    [updateSettings],
  );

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
      monoFontFamily: monoFontDraft,
      codeFontSize: sizeDraftToOverride(codeSizeDraft),
    }),
    [codeSizeDraft, contentSizeDraft, monoFontDraft],
  );

  return (
    <View>
      <SettingsSection title={t("settings.appearance.theme.title")}>
        <View style={[settingsStyles.card, styles.themeCard]}>
          <ThemePicker />
        </View>
      </SettingsSection>
      <AppBackgroundSection />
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
      <SettingsSection title={t("settings.appearance.layout.title")}>
        <View style={settingsStyles.card}>
          <ContentWidthRow value={settings.contentWidth} onChange={handleContentWidthChange} />
          <PillsPositionRow
            value={settings.composerPillsPosition}
            onChange={handlePillsPositionChange}
          />
          <AgentTelemetrySetting />
        </View>
      </SettingsSection>
      <BuiltInToolsSection />
      {/* Fonts stays last: the live preview below it reflects every font and syntax control. */}
      <SettingsSection
        title={t("settings.appearance.fonts.title")}
        testID="settings-appearance-fonts"
      >
        <View style={settingsStyles.card}>
          {showInterfaceFontFamilyRow ? (
            <FontFamilyRow
              title={t("settings.appearance.fonts.interfaceFont")}
              hint={t("settings.appearance.fonts.interfaceFontHint")}
              accessibilityLabel={t("settings.appearance.fonts.interfaceFontAccessibility")}
              placeholder={uiFontPlaceholder}
              value={settings.uiFontFamily}
              draft={uiFontDraft}
              withBorder={false}
              onChangeDraft={setUiFontDraft}
              onCommit={commitUiFontFamily}
              kind="interface"
              systemLabel={t("settings.appearance.fonts.systemDefault")}
              testID="settings-appearance-font-interface-font"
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
            min={MIN_UI_BASE_FONT_SIZE}
            max={MAX_UI_BASE_FONT_SIZE}
            onPick={pickUiBaseSize}
            testID="settings-appearance-font-interface-size"
          />
          <FontSizeRow
            title={t("settings.appearance.fonts.contentSize")}
            hint={t("settings.appearance.fonts.contentSizeHint")}
            accessibilityLabel={t("settings.appearance.fonts.contentSizeAccessibility")}
            draft={contentSizeDraft}
            onChangeDraft={handleContentSizeChange}
            onCommit={commitContentSize}
            min={MIN_CONTENT_FONT_SIZE}
            max={MAX_CONTENT_FONT_SIZE}
            onPick={pickContentSize}
            testID="settings-appearance-font-content-size"
          />
          <FontFamilyRow
            title={t("settings.appearance.fonts.codeFont")}
            hint={t("settings.appearance.fonts.codeFontHint")}
            accessibilityLabel={t("settings.appearance.fonts.codeFontAccessibility")}
            placeholder={monoFontPlaceholder}
            value={settings.monoFontFamily}
            draft={monoFontDraft}
            withBorder
            onChangeDraft={setMonoFontDraft}
            onCommit={commitMonoFontFamily}
            kind="code"
            systemLabel={t("settings.appearance.fonts.systemDefault")}
            testID="settings-appearance-font-code-font"
          />
          <FontSizeRow
            title={t("settings.appearance.fonts.codeSize")}
            hint={t("settings.appearance.fonts.codeSizeHint")}
            accessibilityLabel={t("settings.appearance.fonts.codeSizeAccessibility")}
            draft={codeSizeDraft}
            onChangeDraft={handleCodeSizeChange}
            onCommit={commitCodeSize}
            min={MIN_CODE_FONT_SIZE}
            max={MAX_CODE_FONT_SIZE}
            onPick={pickCodeSize}
            testID="settings-appearance-font-code-size"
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
  rowStacked: {
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "flex-start",
    gap: theme.spacing[2],
  },
  rowContentStacked: {
    // A zero flex basis collapses the text's height in a column; keep an auto basis.
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: "auto",
    marginRight: 0,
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
  fontFamilyInput: {
    flexGrow: 1,
    flexShrink: 1,
    maxWidth: 280,
    minHeight: 36,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    textAlign: "left",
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
  contentWidthRow: {
    alignItems: "flex-start",
    gap: theme.spacing[2],
    padding: theme.spacing[4],
  },
  unit: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  placeholderColor: {
    color: theme.colors.foregroundMuted,
  },
}));
