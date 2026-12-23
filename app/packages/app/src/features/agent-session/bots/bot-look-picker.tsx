// The Bot look picker. Adapted from OpenBot (MIT, Copyright (c) 2026 CopilotKit,
// github.com/CopilotKit/OpenBot, upstream revision 1348fc64834d249a711eb61d65c734ff38500386):
// app/src/skins/skin-picker.tsx (an appearance choice is a named option with a one-line
// description and one selected state). Redrawn with Amble's controls for a Bot's Orb or Pet.
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import Palette from "lucide-react-native/icons/palette";
import PawPrint from "lucide-react-native/icons/paw-print";
import { useTranslation } from "react-i18next";
import { ColorPicker } from "@/components/ui/color-picker";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import { LookOrb, PetGallery, isPetChoice, useBotLook } from "@/features/agent-session/bots/pets";
import {
  ballChoiceId,
  ballSeedColors,
  ORB_PALETTES,
  parseBallChoice,
  type BallColors,
} from "@/features/agent-session/bots/pets/look/bot-look";
import { DotMascot } from "./mascot";

const MENU_HEIGHT = 560;
const MENU_WIDTH = 320;
const SELECTED = { selected: true };
const UNSELECTED = { selected: false };
const STOP_SLOTS = ["first", "second", "third", "fourth"] as const;
const MIN_STOPS = 2;
const MAX_STOPS = 4;

/** The colours the orb currently shows: saved custom stops, else the seeded palette. */
function shownBallColors(choice: string | undefined, dotId: string): BallColors {
  const custom = parseBallChoice(choice);
  if (custom) return custom;
  const legacy = choice && !isPetChoice(choice) ? choice : dotId;
  return ballSeedColors(legacy);
}

function LookOption({
  title,
  description,
  preview,
  ballColors,
  selected,
  onPress,
  testID,
}: {
  title: string;
  description: string;
  preview: "ball" | "pet";
  ballColors?: BallColors;
  selected: boolean;
  onPress(): void;
  testID: string;
}) {
  return (
    <PressHighlight
      accessibilityRole="radio"
      accessibilityLabel={`${title}. ${description}`}
      accessibilityState={selected ? { checked: true } : { checked: false }}
      aria-checked={selected}
      onPress={onPress}
      style={[styles.option, selected && styles.optionSelected]}
      testID={testID}
    >
      <View style={styles.optionPreview}>
        {preview === "ball" ? (
          <LookOrb colors={ballColors ?? ORB_PALETTES[0]!} size={32} still />
        ) : (
          <PawPrint size={20} color={styles.muted.color} />
        )}
      </View>
      <View style={styles.optionText}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.optionDescription}>{description}</Text>
      </View>
      {selected ? (
        <View style={styles.optionCheck} testID={`${testID}-check`}>
          <Check size={16} color={styles.accent.color} />
        </View>
      ) : null}
    </PressHighlight>
  );
}

function PresetTile({
  label,
  colors,
  selected,
  onPress,
  testID,
}: {
  label: string;
  colors: BallColors;
  selected: boolean;
  onPress(): void;
  testID: string;
}) {
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected ? SELECTED : UNSELECTED}
      onPress={onPress}
      style={[styles.preset, selected && styles.presetSelected]}
      testID={testID}
    >
      <LookOrb colors={colors} size={28} still />
    </PressHighlight>
  );
}

function BallPanel({
  choice,
  colors,
  defaultColors,
  customColors,
  activeStop,
  activeColor,
  onChooseDefault,
  onChoosePreset,
  onSetEditing,
  onChangeColor,
  onAddColor,
  onRemoveColor,
}: {
  choice: string | undefined;
  colors: BallColors;
  defaultColors: BallColors;
  customColors: BallColors | null;
  activeStop: number;
  activeColor: string;
  onChooseDefault(): void;
  onChoosePreset(preset: BallColors): void;
  onSetEditing(index: number): void;
  onChangeColor(hex: string): void;
  onAddColor(): void;
  onRemoveColor(): void;
}) {
  const { t } = useTranslation();
  const samePreset = (preset: BallColors) =>
    customColors !== null &&
    customColors.length === preset.length &&
    customColors.every((color, index) => color === preset[index]);
  return (
    <View style={styles.panel} testID="bot-look-ball-panel">
      <Text style={styles.sectionLabel}>{t("Orb colours")}</Text>
      <View style={styles.presets}>
        <PresetTile
          label={t("Default")}
          colors={defaultColors}
          selected={choice === undefined}
          onPress={onChooseDefault}
          testID="bot-look-default"
        />
        {ORB_PALETTES.map((preset, index) => (
          <PresetTile
            key={preset.join("-")}
            label={t("Preset {{number}}", { number: index + 1 })}
            colors={preset}
            selected={choice !== undefined && samePreset(preset)}
            onPress={() => onChoosePreset(preset)}
            testID={`bot-look-preset-${index}`}
          />
        ))}
      </View>
      <Text style={styles.hint}>{t("Choose a colour, then adjust it below.")}</Text>
      <View style={styles.swatches}>
        {STOP_SLOTS.slice(0, colors.length).map((slot, position) => (
          <PressHighlight
            key={slot}
            accessibilityRole="button"
            accessibilityLabel={t("Colour {{number}}", { number: position + 1 })}
            accessibilityState={position === activeStop ? SELECTED : UNSELECTED}
            onPress={() => onSetEditing(position)}
            style={[styles.swatch, position === activeStop && styles.swatchActive]}
            testID={`bot-look-swatch-${position}`}
          >
            <View
              style={[styles.swatchFill, { backgroundColor: colors[position] ?? colors[0]! }]}
            />
          </PressHighlight>
        ))}
        {colors.length < MAX_STOPS ? (
          <PressHighlight
            accessibilityRole="button"
            accessibilityLabel={t("Add a colour")}
            onPress={onAddColor}
            style={styles.countButton}
            testID="bot-look-colour-add"
          >
            <Text style={styles.countText}>{t("Add colour")}</Text>
          </PressHighlight>
        ) : null}
        {colors.length > MIN_STOPS ? (
          <PressHighlight
            accessibilityRole="button"
            accessibilityLabel={t("Remove the last colour")}
            onPress={onRemoveColor}
            style={styles.removeButton}
            testID="bot-look-colour-remove"
          >
            <Text style={styles.countText}>{t("Remove")}</Text>
          </PressHighlight>
        ) : null}
      </View>
      <ColorPicker
        id={`bot-ball-colour-${activeStop}`}
        label={t("Colour {{number}}", { number: activeStop + 1 })}
        value={activeColor}
        onChange={onChangeColor}
        testID={`bot-ball-colour-${activeStop}`}
      />
    </View>
  );
}

/**
 * The look and pet picker for one Bot. The Bot's picture sits beside a palette button that opens
 * a compact panel (attached on a wide screen, a bottom sheet on a compact one); choosing saves for
 * this Bot straight away. Two look options, laid out like OpenBot's appearance picker, switch
 * between an orb (default, seeded, a preset or 2-4 custom colours) and the pet gallery.
 */
export function BotLookPicker({
  dotId,
  choice,
  onChange,
}: {
  dotId: string;
  choice: string | undefined;
  onChange(choice: string | undefined): void;
}) {
  const { t } = useTranslation();
  const orbLook = useBotLook().id === "orb";
  const petChosen = isPetChoice(choice);
  const [panel, setPanel] = useState<"ball" | "pet">(() => (petChosen ? "pet" : "ball"));
  const [editing, setEditing] = useState(0);
  const colors = useMemo(() => shownBallColors(choice, dotId), [choice, dotId]);
  const defaultColors = useMemo(() => ballSeedColors(dotId), [dotId]);
  const customColors = useMemo(() => parseBallChoice(choice), [choice]);
  const activeStop = Math.min(editing, colors.length - 1);
  const activeColor = (colors[activeStop] ?? colors[0]!) as string;
  const seed = !petChosen && !customColors && choice ? choice : dotId;

  const chooseBall = useCallback(() => {
    setPanel("ball");
    if (isPetChoice(choice)) onChange(undefined);
  }, [choice, onChange]);
  const choosePet = useCallback(() => setPanel("pet"), []);
  const chooseDefault = useCallback(() => onChange(undefined), [onChange]);
  const choosePreset = useCallback(
    (preset: BallColors) => onChange(ballChoiceId(preset)),
    [onChange],
  );
  const changeColor = useCallback(
    (hex: string) => {
      const next = colors.map((color, index) => (index === activeStop ? hex.toUpperCase() : color));
      onChange(ballChoiceId(next as unknown as BallColors));
    },
    [activeStop, colors, onChange],
  );
  const addColor = useCallback(() => {
    if (colors.length >= MAX_STOPS) return;
    const extra = ballSeedColors(seed)[colors.length % 3] ?? colors[0]!;
    onChange(ballChoiceId([...colors, extra] as unknown as BallColors));
    setEditing(colors.length);
  }, [colors, onChange, seed]);
  const removeColor = useCallback(() => {
    if (colors.length <= MIN_STOPS) return;
    setEditing((current) => Math.min(current, colors.length - 2));
    onChange(ballChoiceId(colors.slice(0, -1) as unknown as BallColors));
  }, [colors, onChange]);

  return (
    <View style={styles.outer}>
      <View style={styles.root} testID="bot-icon-picker">
        <DotMascot identity={dotId} choice={choice} look="pet" />
        <DropdownMenu compactMode="sheet">
          <DropdownMenuTrigger
            accessibilityRole="button"
            accessibilityLabel={t("Change look")}
            style={styles.trigger}
            testID="bot-icon-picker-toggle"
          >
            <Palette size={16} color={styles.muted.color} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="bottom"
            align="center"
            width={MENU_WIDTH}
            maxHeight={MENU_HEIGHT}
            scrollable
            sheetTitle={t("Bot look")}
            testID="bot-icon-choices"
          >
            <View style={styles.body}>
              <View accessibilityRole="radiogroup" style={styles.options}>
                <LookOption
                  title={t("Orb")}
                  description={t("An animated orb with your colours.")}
                  preview="ball"
                  ballColors={petChosen ? defaultColors : colors}
                  selected={panel === "ball"}
                  onPress={chooseBall}
                  testID="bot-look-ball-option"
                />
                <LookOption
                  title={t("Pet")}
                  description={t("An animated pet for this Bot.")}
                  preview="pet"
                  selected={panel === "pet"}
                  onPress={choosePet}
                  testID="bot-look-pet-option"
                />
              </View>
              {panel === "ball" ? (
                <BallPanel
                  choice={choice}
                  colors={colors}
                  defaultColors={defaultColors}
                  customColors={customColors}
                  activeStop={activeStop}
                  activeColor={activeColor}
                  onChooseDefault={chooseDefault}
                  onChoosePreset={choosePreset}
                  onSetEditing={setEditing}
                  onChangeColor={changeColor}
                  onAddColor={addColor}
                  onRemoveColor={removeColor}
                />
              ) : null}
              {panel === "pet" ? (
                <View testID="bot-look-pet-panel">
                  <PetGallery choice={choice} onChoose={onChange} />
                </View>
              ) : null}
            </View>
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
      {orbLook ? (
        <Text style={styles.note} testID="bot-icon-orb-note">
          {t("Bots show as orbs on this device.")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  outer: { gap: theme.spacing[1], alignItems: "center" },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  root: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[2],
  },
  trigger: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  muted: { color: theme.colors.foregroundMuted },
  accent: { color: theme.colors.accent },
  body: { padding: theme.spacing[2], gap: theme.spacing[2] },
  options: { gap: theme.spacing[1] },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  optionSelected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 },
  optionPreview: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  optionText: { flex: 1, gap: 2 },
  optionTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  optionDescription: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  optionCheck: { width: 20, alignItems: "center" },
  panel: { gap: theme.spacing[2] },
  sectionLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1] },
  preset: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    borderWidth: 2,
    borderColor: "transparent",
  },
  presetSelected: { borderColor: theme.colors.accent },
  swatches: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  swatch: {
    width: 34,
    height: 34,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    borderWidth: 2,
    borderColor: theme.colors.border,
  },
  swatchActive: { borderColor: theme.colors.accent },
  swatchFill: { width: "100%", height: "100%", borderRadius: 13 },
  removeButton: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  countButton: {
    marginLeft: "auto",
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  countText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
