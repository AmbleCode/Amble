import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { isWeb } from "@/constants/platform";
import { settingsStyles } from "@/styles/settings";
import type { ExtensionDemo, ImageResolver } from "./demo";
import { resolveDemoImage } from "./demo-media";
import { DemoVideoPlayer } from "./demo-video";
import { usePrefersReducedMotion } from "./use-reduced-motion";

function StepButton({
  index,
  selected,
  label,
  onSelect,
}: {
  index: number;
  selected: boolean;
  label: string;
  onSelect(index: number): void;
}) {
  const select = useCallback(() => onSelect(index), [index, onSelect]);
  const state = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      size="sm"
      variant={selected ? "secondary" : "ghost"}
      accessibilityLabel={label}
      accessibilityState={state}
      onPress={select}
    >
      {String(index + 1)}
    </Button>
  );
}

/**
 * A short walkthrough recorded from the extension: captioned steps with previous/next
 * and numbered step buttons, plus an optional video. Animated images and video start
 * only when the person has not asked their system to reduce motion; otherwise a still
 * is shown and animation is an explicit choice. Viewing never installs or contacts a host.
 */
export function ExtensionDemoView({
  demo,
  extensionName,
  extensionVersion,
  resolveImage = resolveDemoImage,
}: {
  demo: ExtensionDemo | null;
  extensionName: string;
  extensionVersion: string;
  resolveImage?: ImageResolver;
}) {
  const { t } = useTranslation();
  if (!demo)
    return (
      <Text style={settingsStyles.rowHint} testID="extension-demo-unavailable">
        {t("extensionDemo.unavailable")}
      </Text>
    );
  return (
    <RecordedDemoView
      key={JSON.stringify(demo)}
      demo={demo}
      extensionName={extensionName}
      extensionVersion={extensionVersion}
      resolveImage={resolveImage}
    />
  );
}

function RecordedDemoView({
  demo,
  extensionName,
  extensionVersion,
  resolveImage,
}: {
  demo: ExtensionDemo;
  extensionName: string;
  extensionVersion: string;
  resolveImage: ImageResolver;
}) {
  const { t } = useTranslation();
  const reducedMotion = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  // An explicit play/pause applies to one step only and never carries to another.
  const [override, setOverride] = useState<{ index: number; playing: boolean } | null>(null);
  const stage = useRef<View | null>(null);
  const count = demo.steps.length;
  const step = demo.steps[Math.min(index, count - 1)];
  const select = useCallback((next: number) => {
    setIndex(next);
    setOverride(null);
  }, []);
  const previous = useCallback(() => select(Math.max(0, index - 1)), [index, select]);
  const next = useCallback(() => select(Math.min(count - 1, index + 1)), [count, index, select]);
  const playing = override?.index === index ? override.playing : !reducedMotion;
  const toggleAnimation = useCallback(
    () => setOverride({ index, playing: !playing }),
    [index, playing],
  );

  // Arrow keys move between steps while the stage has focus (web and desktop).
  useEffect(() => {
    const node = stage.current as unknown as HTMLElement | null;
    if (!isWeb || !node || typeof node.addEventListener !== "function") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        previous();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        next();
      }
    };
    node.addEventListener("keydown", onKeyDown);
    return () => node.removeEventListener("keydown", onKeyDown);
  }, [next, previous]);

  const animatedPlaying = step.animated === true && playing;
  const shownImage = step.animated && !animatedPlaying ? step.poster! : step.image;
  const source = resolveImage(shownImage);
  const imageFailed = failedImages.has(shownImage);
  const imageError = useCallback(
    () => setFailedImages((current) => new Set([...current, shownImage])),
    [shownImage],
  );
  let recordingLabel = t("extensionDemo.staticNotice");
  if (demo.recordedVersion) {
    const key =
      demo.recordedVersion === extensionVersion
        ? "extensionDemo.recorded"
        : "extensionDemo.versionMismatch";
    recordingLabel = t(key, {
      name: extensionName,
      version: demo.recordedVersion,
      current: extensionVersion,
    });
  }
  const stepLabel = t("extensionDemo.step", { number: index + 1, total: count });

  return (
    <View style={styles.root} testID="extension-demo">
      <View style={styles.header}>
        {demo.title ? (
          <Text role="heading" style={styles.captionText}>
            {demo.title}
          </Text>
        ) : null}
        {demo.summary ? <Text style={styles.captionText}>{demo.summary}</Text> : null}
        <Text style={settingsStyles.rowHint}>{recordingLabel}</Text>
      </View>
      {demo.video ? <DemoVideoPlayer video={demo.video} reducedMotion={reducedMotion} /> : null}
      <View
        ref={stage}
        focusable
        role="group"
        accessibilityLabel={t("extensionDemo.walkthrough", {
          name: extensionName,
        })}
        style={styles.stage}
        testID="extension-demo-stage"
      >
        {source && !imageFailed ? (
          <Image
            source={source}
            accessibilityLabel={step.alt}
            resizeMode="contain"
            style={styles.image}
            testID="extension-demo-image"
            onError={imageError}
          />
        ) : (
          <Text style={settingsStyles.rowHint}>{t("extensionDemo.imageUnavailable")}</Text>
        )}
      </View>
      <View accessibilityLiveRegion="polite" style={styles.caption}>
        <Text style={settingsStyles.rowHint}>{stepLabel}</Text>
        <Text style={styles.captionText} testID="extension-demo-caption">
          {step.caption}
        </Text>
      </View>
      {step.animated ? (
        <View style={styles.row}>
          <Button size="sm" variant="outline" onPress={toggleAnimation}>
            {animatedPlaying ? t("extensionDemo.pause") : t("extensionDemo.play")}
          </Button>
        </View>
      ) : null}
      {count > 1 ? (
        <View style={styles.controls}>
          <Button variant="outline" size="sm" disabled={index === 0} onPress={previous}>
            {t("extensionDemo.previous")}
          </Button>
          <View style={styles.steps}>
            {demo.steps.map((item, position) => (
              <StepButton
                key={`${item.image}:${item.caption}`}
                index={position}
                selected={position === index}
                label={t("extensionDemo.stepButton", {
                  number: position + 1,
                  caption: item.caption,
                })}
                onSelect={select}
              />
            ))}
          </View>
          <Button variant="outline" size="sm" disabled={index === count - 1} onPress={next}>
            {t("extensionDemo.next")}
          </Button>
        </View>
      ) : null}
      {demo.walkthrough?.map((text, position) => (
        <Text key={text} style={styles.captionText}>
          {position + 1}. {text}
        </Text>
      ))}
      {demo.agentUses?.length ? (
        <View style={styles.caption}>
          <Text role="heading" style={styles.captionText}>
            {t("extensionDemo.agentUses")}
          </Text>
          {demo.agentUses.map((text) => (
            <Text key={text} style={styles.captionText}>
              {text}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3], minWidth: 0 },
  header: { minWidth: 0 },
  stage: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    overflow: "hidden",
  },
  image: { width: "100%", height: "100%" },
  caption: { gap: theme.spacing[1], minWidth: 0 },
  captionText: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  controls: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  steps: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1], flexShrink: 1 },
}));
