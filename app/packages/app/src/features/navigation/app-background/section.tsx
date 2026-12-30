// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/components/BackgroundSetting.tsx at snapshot fdc72271.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: React Native controls, Amble's words and locales, a glow colour of its own,
// no per-bot backgrounds, no file limits.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { dotsRepository } from "@/features/agent-session/bots/device-store";
import type { Dot } from "@/features/agent-session/bots/model";
import { Image, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { AppearanceText as Text } from "@/appearance/text";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SteppedSlider } from "@/components/ui/stepped-slider";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { appBackgroundResources, type AppBackgroundStrings } from "@/i18n/resources/app-background";
import {
  BACKGROUND_KINDS,
  BLUR_MAX,
  DIM_MAX,
  applyAnyway,
  applySaferShade,
  backgroundReadability,
  saferPick,
  glowForBot,
  setBotGlow,
  setGlow,
  setGradient,
  setKind,
  setPicture,
  setSolid,
  swapGradient,
  withoutPicture,
  type Background,
  type BackgroundKind,
} from "./background";
import {
  GRADIENT_PRESETS,
  GROUND_HEX,
  INK,
  SAFE_SHADES,
  dimToRead,
  isHex,
  pictureGround,
  showRatio,
  type Level,
  type Mode,
} from "./contrast";
import { ColorPicker } from "@/components/ui/color-picker";
import { BackgroundFill } from "./layer";
import { pickBackgroundPicture } from "./pick-picture";
import { useBackgroundStore } from "./store";

type Words = (key: keyof AppBackgroundStrings, vars?: Record<string, string | number>) => string;

function useWords(): Words {
  const { t } = useTranslation();
  return useCallback<Words>(
    (key, vars) =>
      t(`appBackground.${key}`, { defaultValue: appBackgroundResources.en[key], ...vars }),
    [t],
  );
}

/** A hex field that lets you type: it commits once what's typed is a color, and shows the pick again when you leave it. */
function HexField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const { onChange, value } = props;
  const input = useRef<EditingTextInputHandle>(null);
  const typedColor = useRef(value);
  // A pick made elsewhere (a shade, a preset, a swap) is shown; what's being typed is left alone.
  useEffect(() => {
    if (value !== typedColor.current) input.current?.replaceText(value);
    typedColor.current = value;
  }, [value]);
  const type = useCallback(
    (text: string) => {
      const typed = text.trim();
      const full = typed.startsWith("#") ? typed : `#${typed}`;
      if (!isHex(full)) return;
      typedColor.current = full.toUpperCase();
      onChange(full);
    },
    [onChange],
  );
  const leave = useCallback(() => input.current?.replaceText(value), [value]);
  return (
    <FormTextInput
      testID={`app-background-${props.id}-hex`}
      accessibilityLabel={props.label}
      ref={input}
      initialValue={value}
      onChangeText={type}
      onBlur={leave}
      autoCapitalize="characters"
      autoCorrect={false}
      maxLength={7}
      style={styles.hex}
    />
  );
}

/** A swatch that opens the color picker, and the hex for typing or pasting. */
function ColorField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((was) => !was), []);
  return (
    <View style={styles.cell}>
      <Text style={styles.label}>{props.label}</Text>
      <View style={styles.inline}>
        <Pressable
          testID={`app-background-${props.id}-swatch`}
          accessibilityRole="button"
          accessibilityLabel={props.label}
          aria-expanded={open}
          onPress={toggle}
          style={[styles.swatchFrame, open && styles.selected]}
        >
          <View style={[styles.swatch, { backgroundColor: props.value }]} />
        </Pressable>
        <View style={styles.hexSlot}>
          <HexField {...props} />
        </View>
      </View>
      {open ? <ColorPicker {...props} testID={`app-background-${props.id}`} /> : null}
    </View>
  );
}

const steps = (values: number[], unit: string) =>
  values.map((value) => ({ value: String(value), label: `${value}${unit}` }));
const TENS = Array.from({ length: 11 }, (_, i) => i * 10);
const DIM_STEPS = steps(
  TENS.filter((v) => v <= DIM_MAX),
  "%",
);
const BLUR_STEPS = steps(
  TENS.filter((v) => v <= BLUR_MAX),
  "",
);
const ANGLE_STEPS = steps([0, 45, 90, 135, 180, 225, 270, 315], "°");

function Slider(props: {
  id: string;
  label: string;
  value: number;
  unit: string;
  step: number;
  options: { value: string; label: string }[];
  onChange: (value: number) => void;
}) {
  const { onChange } = props;
  const change = useCallback((value: string) => onChange(Number(value)), [onChange]);
  return (
    <View style={styles.slider}>
      <View style={styles.sliderHead}>
        <Text style={styles.label}>{props.label}</Text>
        <Text style={styles.label}>{`${props.value}${props.unit}`}</Text>
      </View>
      <SteppedSlider
        testID={`app-background-${props.id}`}
        accessibilityLabel={props.label}
        options={props.options}
        value={String(Math.round(props.value / props.step) * props.step)}
        onValueChange={change}
      />
    </View>
  );
}

function ModeChoice(props: { mode: Mode; onChange: (mode: Mode) => void; words: Words }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.words("colorsFor")}</Text>
      <SegmentedControl<Mode>
        testID="app-background-mode"
        size="sm"
        value={props.mode}
        onValueChange={props.onChange}
        options={[
          { value: "dark", label: props.words("darkMode") },
          { value: "light", label: props.words("lightMode") },
        ]}
      />
    </View>
  );
}

/** The app in miniature, on the background as it was picked. */
function Preview(props: { background: Background; mode: Mode; words: Words }) {
  const { background, mode } = props;
  const { kind, picture } = background;
  return (
    <View
      style={[styles.preview, { backgroundColor: GROUND_HEX[mode] }]}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
    >
      {kind === "picture" && picture.uri ? (
        <Image
          source={{ uri: picture.uri }}
          resizeMode="cover"
          blurRadius={Math.round(picture.blur / 4)}
          style={[styles.fill, { opacity: (100 - picture.dim) / 100 }]}
        />
      ) : (
        <View style={[styles.fill, kind === "glow" && styles.glowPreview]}>
          <BackgroundFill background={background} mode={mode} />
        </View>
      )}
      <View style={styles.previewBody}>
        <Text style={{ color: INK[mode].text }}>{props.words("sampleText")}</Text>
        <Text style={{ color: INK[mode].secondary }}>{props.words("thisDevice")}</Text>
      </View>
    </View>
  );
}

const MARK: Record<Level, string> = { ok: "✓", amber: "!", red: "✕" };
const TITLE = { ok: "easy", amber: "harder", red: "tooHard" } as const;

function checkGround(background: Background, mode: Mode): string {
  const { kind, picture } = background;
  if (kind === "solid") return background.solid[mode].color;
  if (kind === "gradient") return background.gradient[mode].from;
  if (kind === "picture") return pictureGround(picture, picture.dim, mode);
  return GROUND_HEX[mode];
}

function ReadabilityCheck(props: {
  background: Background;
  mode: Mode;
  update: (next: Background) => void;
  words: Words;
}) {
  const { background, mode, update, words } = props;
  const read = backgroundReadability(background, mode);
  const safer = useMemo(() => saferPick(background, mode), [background, mode]);
  const applySafer = useCallback(
    () => update(applySaferShade(background, mode)),
    [background, mode, update],
  );
  const anyway = useCallback(
    () => update(applyAnyway(background, mode)),
    [background, mode, update],
  );
  const { kind, picture } = background;
  const saferDim =
    kind === "picture" && read ? dimToRead(picture, mode, picture.dim, DIM_MAX) : null;
  const dimTo = useCallback(() => {
    if (saferDim !== null) update(setPicture(background, { dim: saferDim }));
  }, [background, saferDim, update]);
  if (!read) return null;
  const { level } = read;
  const modeName = words(mode === "dark" ? "darkMode" : "lightMode");
  const secondary = read.weakest === "secondary";
  const ratio = showRatio(secondary ? read.secondary : read.text);
  let body: string;
  if (level === "ok") body = words("okBody", { mode: modeName });
  else if (level === "amber")
    body = words(secondary ? "amberSecondary" : "amberText", { ratio, mode: modeName });
  else body = words(secondary ? "redSecondary" : "redText", { ratio, mode: modeName });
  const accepted =
    kind === "solid"
      ? background.solid[mode].acceptedLowContrast
      : kind === "gradient" && background.gradient[mode].acceptedLowContrast;
  const ground = checkGround(background, mode);
  return (
    <View style={styles.check} testID={`app-background-check-${level}`}>
      <Text style={styles.strong}>{`${MARK[level]} ${words(TITLE[level])}`}</Text>
      <Text style={styles.meta}>{body}</Text>
      <View style={styles.inline}>
        <Text style={[styles.sample, { backgroundColor: ground, color: INK[mode].text }]}>
          {`${words("text")} ${showRatio(read.text)} : 1`}
        </Text>
        <Text style={[styles.sample, { backgroundColor: ground, color: INK[mode].secondary }]}>
          {`${words("secondaryText")} ${showRatio(read.secondary)} : 1`}
        </Text>
      </View>
      {level !== "ok" && safer ? (
        <>
          <View style={styles.inline}>
            <Button testID="app-background-safer" size="sm" onPress={applySafer}>
              {words("useSafer")}
            </Button>
            {!accepted ? (
              <Button testID="app-background-anyway" size="sm" variant="ghost" onPress={anyway}>
                {words("applyAnyway")}
              </Button>
            ) : null}
          </View>
          <View style={styles.inline}>
            {safer.colors.map((color, index) => (
              // eslint-disable-next-line react/no-array-index-key -- two stops can be the same colour
              <View key={`${index}-${color}`} style={styles.inline}>
                <View style={[styles.swatch, { backgroundColor: color }]} />
                <Text style={styles.meta}>{color}</Text>
              </View>
            ))}
            <Text style={styles.meta}>{`→ ${showRatio(safer.read.worst)} : 1`}</Text>
          </View>
          <Text style={styles.meta}>{words(accepted ? "appliedAsPicked" : "previewOnly")}</Text>
        </>
      ) : null}
      {level !== "ok" && saferDim !== null ? (
        <View style={styles.inline}>
          <Button testID="app-background-dim-to" size="sm" onPress={dimTo}>
            {words("dimTo", { percent: saferDim })}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function Shade(props: { color: string; selected: boolean; onPick: (color: string) => void }) {
  const { color, onPick } = props;
  const press = useCallback(() => onPick(color), [color, onPick]);
  return (
    <Pressable
      testID={`app-background-shade-${color.slice(1)}`}
      accessibilityRole="button"
      accessibilityLabel={color}
      aria-selected={props.selected}
      onPress={press}
      style={[styles.shadeFrame, props.selected && styles.selected]}
    >
      <View style={[styles.shade, { backgroundColor: color }]} />
    </Pressable>
  );
}

function Preset(props: {
  id: (typeof GRADIENT_PRESETS)[number]["id"];
  colors: readonly [string, string];
  selected: boolean;
  label: string;
  onPick: (from: string, to: string) => void;
}) {
  const { colors, onPick } = props;
  const press = useCallback(() => onPick(colors[0], colors[1]), [colors, onPick]);
  return (
    <Button
      testID={`app-background-preset-${props.id}`}
      size="sm"
      variant={props.selected ? "secondary" : "ghost"}
      onPress={press}
    >
      {props.label}
    </Button>
  );
}

interface EditProps {
  background: Background;
  update: (next: Background) => void;
  words: Words;
}

function selectGlowBots(): readonly Dot[] {
  const snapshot = dotsRepository.getSnapshot();
  return snapshot.ready ? snapshot.data.dots : NO_GLOW_BOTS;
}

const NO_GLOW_BOTS: readonly Dot[] = [];

function useGlowBots(): readonly Dot[] {
  return useSyncExternalStore(dotsRepository.subscribe, selectGlowBots, () => NO_GLOW_BOTS);
}

function GlowControls({ background, update, words }: EditProps) {
  const bots = useGlowBots();
  const change = useCallback(
    (value: string) => update(setGlow(background, value)),
    [background, update],
  );
  return (
    <View style={styles.grid}>
      <ColorField id="glow" label={words("glowColor")} value={background.glow} onChange={change} />
      {bots.map((bot) => (
        <BotGlowField
          key={bot.id}
          bot={bot}
          background={background}
          update={update}
          words={words}
        />
      ))}
    </View>
  );
}

function BotGlowField({ bot, background, update, words }: EditProps & { bot: Dot }) {
  const change = useCallback(
    (value: string) => update(setBotGlow(background, bot.id, value)),
    [background, bot.id, update],
  );
  const reset = useCallback(
    () => update(setBotGlow(background, bot.id, null)),
    [background, bot.id, update],
  );
  const picked = Object.hasOwn(background.botGlows, bot.id);
  return (
    <View style={styles.cell}>
      <ColorField
        id={`glow-${bot.id}`}
        label={bot.name}
        value={glowForBot(background, bot)}
        onChange={change}
      />
      {picked ? (
        <View style={styles.inline}>
          <Button
            testID={`app-background-glow-reset-${bot.id}`}
            size="sm"
            variant="ghost"
            onPress={reset}
          >
            {words("remove")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function PictureControls({ background, update, words }: EditProps) {
  const [pickFailed, setPickFailed] = useState(false);
  const choose = useCallback(async () => {
    setPickFailed(false);
    try {
      const picked = await pickBackgroundPicture();
      if (picked) update(setKind(setPicture(background, picked), "picture"));
    } catch {
      setPickFailed(true);
    }
  }, [background, update]);
  const pressChoose = useCallback(() => void choose(), [choose]);
  const remove = useCallback(
    () => update({ ...withoutPicture(background), kind: "picture" }),
    [background, update],
  );
  const dim = useCallback(
    (value: number) => update(setPicture(background, { dim: value })),
    [background, update],
  );
  const blur = useCallback(
    (value: number) => update(setPicture(background, { blur: value })),
    [background, update],
  );
  const { picture } = background;
  return (
    <View style={styles.controls}>
      <Text style={styles.meta}>
        {picture.uri
          ? [picture.name, `${picture.width} × ${picture.height}`].filter(Boolean).join(" · ")
          : words("noPicture")}
      </Text>
      <View style={styles.inline}>
        <Button testID="app-background-choose" size="sm" variant="secondary" onPress={pressChoose}>
          {words("choosePicture")}
        </Button>
        {picture.uri ? (
          <Button testID="app-background-remove" size="sm" variant="ghost" onPress={remove}>
            {words("remove")}
          </Button>
        ) : null}
      </View>
      <Slider
        id="dim"
        label={words("dim")}
        value={picture.dim}
        unit="%"
        step={10}
        options={DIM_STEPS}
        onChange={dim}
      />
      <Slider
        id="blur"
        label={words("blur")}
        value={picture.blur}
        unit=" px"
        step={10}
        options={BLUR_STEPS}
        onChange={blur}
      />
      {pickFailed ? <Text style={styles.error}>{words("pickFailed")}</Text> : null}
    </View>
  );
}

type ModeProps = EditProps & { editing: Mode; setEditing: (mode: Mode) => void };

function SolidControls({ background, update, words, editing, setEditing }: ModeProps) {
  const change = useCallback(
    (value: string) => update(setSolid(background, editing, value)),
    [background, editing, update],
  );
  const pick = background.solid[editing];
  return (
    <View style={styles.controls}>
      <ModeChoice mode={editing} onChange={setEditing} words={words} />
      <ColorField id="solid" label={words("color")} value={pick.color} onChange={change} />
      <Text style={styles.label}>
        {words("shadesFor", { mode: words(editing === "dark" ? "darkMode" : "lightMode") })}
      </Text>
      <View style={styles.wrap}>
        {SAFE_SHADES[editing].map((shade) => (
          <Shade key={shade} color={shade} selected={pick.color === shade} onPick={change} />
        ))}
      </View>
    </View>
  );
}

function GradientControls({ background, update, words, editing, setEditing }: ModeProps) {
  const from = useCallback(
    (value: string) => update(setGradient(background, editing, { from: value })),
    [background, editing, update],
  );
  const to = useCallback(
    (value: string) => update(setGradient(background, editing, { to: value })),
    [background, editing, update],
  );
  const angle = useCallback(
    (value: number) => update(setGradient(background, editing, { angle: value })),
    [background, editing, update],
  );
  const swap = useCallback(
    () => update(swapGradient(background, editing)),
    [background, editing, update],
  );
  const preset = useCallback(
    (a: string, b: string) => update(setGradient(background, editing, { from: a, to: b })),
    [background, editing, update],
  );
  const pick = background.gradient[editing];
  return (
    <View style={styles.controls}>
      <ModeChoice mode={editing} onChange={setEditing} words={words} />
      <View style={styles.grid}>
        <ColorField id="from" label={words("startColor")} value={pick.from} onChange={from} />
        <ColorField id="to" label={words("endColor")} value={pick.to} onChange={to} />
      </View>
      <View style={styles.inline}>
        <Button testID="app-background-swap" size="sm" variant="ghost" onPress={swap}>
          {`${words("swap")} ⇄`}
        </Button>
      </View>
      <Slider
        id="angle"
        label={words("angle")}
        value={pick.angle}
        unit="°"
        step={45}
        options={ANGLE_STEPS}
        onChange={angle}
      />
      <Text style={styles.label}>{words("presets")}</Text>
      <View style={styles.wrap}>
        {GRADIENT_PRESETS.map((entry) => (
          <Preset
            key={entry.id}
            id={entry.id}
            colors={entry[editing]}
            label={words(entry.id)}
            selected={pick.from === entry[editing][0] && pick.to === entry[editing][1]}
            onPick={preset}
          />
        ))}
      </View>
    </View>
  );
}

function Controls(props: ModeProps): ReactNode {
  switch (props.background.kind) {
    case "none":
      return null;
    case "glow":
      return <GlowControls {...props} />;
    case "picture":
      return <PictureControls {...props} />;
    case "solid":
      return <SolidControls {...props} />;
    case "gradient":
      return <GradientControls {...props} />;
  }
}

const KIND_WORD = {
  none: "none",
  glow: "glow",
  picture: "image",
  solid: "solid",
  gradient: "gradient",
} as const;

function Section({ windowMode }: { windowMode: Mode }) {
  const words = useWords();
  const background = useBackgroundStore((state) => state.background);
  const update = useBackgroundStore((state) => state.update);
  const saveFailed = useBackgroundStore((state) => state.saveFailed);
  const [editing, setEditing] = useState<Mode>(windowMode);
  const setChoice = useCallback(
    (kind: BackgroundKind) => update(setKind(background, kind)),
    [background, update],
  );
  const { kind } = background;
  // A solid or a gradient is checked in the mode being edited; a picture in the mode the app is in.
  const mode = kind === "solid" || kind === "gradient" ? editing : windowMode;
  return (
    <SettingsSection title={words("title")} testID="settings-appearance-background">
      <View style={styles.card}>
        <SegmentedControl<BackgroundKind>
          testID="app-background-kind"
          style={styles.kindControl}
          size="sm"
          value={kind}
          onValueChange={setChoice}
          options={BACKGROUND_KINDS.map((value) => ({ value, label: words(KIND_WORD[value]) }))}
        />
        <Controls
          background={background}
          editing={editing}
          setEditing={setEditing}
          update={update}
          words={words}
        />
        {kind !== "none" ? <Preview background={background} mode={mode} words={words} /> : null}
        <ReadabilityCheck background={background} mode={mode} update={update} words={words} />
        {kind === "solid" || kind === "gradient" ? (
          <Text style={styles.meta}>{words("ownPick")}</Text>
        ) : null}
        {saveFailed ? <Text style={styles.error}>{words("saveFailed")}</Text> : null}
      </View>
    </SettingsSection>
  );
}

const ThemedSection = withUnistyles(Section, (theme) => ({
  windowMode: theme.colorScheme as Mode,
}));

/** Settings > Appearance > Background. */
export function AppBackgroundSection() {
  return <ThemedSection />;
}

const styles = StyleSheet.create((theme) => ({
  card: { gap: theme.spacing[3], alignItems: "stretch" },
  kindControl: { backgroundColor: "transparent" },
  controls: { gap: theme.spacing[3] },
  field: { gap: theme.spacing[2], alignItems: "stretch" },
  // As many columns as fit; a phone has room for one.
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  cell: { width: 220, maxWidth: "100%", gap: theme.spacing[2], alignItems: "stretch" },
  inline: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1] },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  strong: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  swatchFrame: {
    padding: 2,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 2,
    borderColor: "transparent",
  },
  // Takes what the swatch leaves, so the field never drops under it in a grid cell.
  hexSlot: { flex: 1, minWidth: 0 },
  hex: {
    width: 104,
    height: 32,
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  shadeFrame: { padding: 3, borderRadius: 999, borderWidth: 2, borderColor: "transparent" },
  selected: { borderColor: theme.colors.foreground },
  shade: {
    width: 24,
    height: 24,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  slider: { gap: theme.spacing[1], maxWidth: 420 },
  sliderHead: { flexDirection: "row", justifyContent: "space-between" },
  preview: {
    height: 96,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  fill: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
  glowPreview: { opacity: 0.18 },
  previewBody: { padding: theme.spacing[3], gap: theme.spacing[1] },
  check: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sample: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
    fontSize: theme.fontSize.sm,
  },
}));
