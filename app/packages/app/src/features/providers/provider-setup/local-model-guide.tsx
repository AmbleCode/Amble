import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { PressHighlight } from "@/components/ui/press-highlight";
import { ScrollView } from "@/components/ui/scroll-view";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  AdaptiveModalSheet,
  SHEET_HORIZONTAL_PADDING_SCALE,
} from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { openExternalUrl } from "@/utils/open-external-url";
import { copyToClipboard } from "@/utils/copy-to-clipboard";
import { useHostFeature } from "@/runtime/host-features";
import type { LocalModelPrerequisite } from "@getpaseo/protocol/local-model";
import { localModelScreenshots } from "./local-model-screenshots";
import {
  localModelGuideSteps,
  localModelRunnerNames,
  type LocalModelRunner,
} from "./local-model-guide-data";
import { useLocalModelSetup, type LocalModelController } from "./use-local-model";
import { LocalModelsSheet } from "@/features/models/local-models";

const header = { title: "Set up a local model" };
const snapPoints = ["90%"];

function statusLabel(status: LocalModelPrerequisite["status"]): string {
  if (status === "satisfied") return "Done";
  if (status === "manual") return "Manual step";
  return "To do";
}

function RequirementRow({
  item,
  onShowHow,
}: {
  item: LocalModelPrerequisite;
  onShowHow: (id: LocalModelPrerequisite["id"]) => void;
}) {
  const showHow = useCallback(() => onShowHow(item.id), [onShowHow, item.id]);
  return (
    <View style={styles.req} testID={`local-model-req-${item.id}`}>
      <Text style={styles.reqLabel} numberOfLines={1}>
        {item.label}
      </Text>
      <Text style={styles.reqStatus}>{statusLabel(item.status)}</Text>
      {item.status === "satisfied" ? null : (
        <Button variant="outline" onPress={showHow} testID="local-model-show-how">
          Show me how
        </Button>
      )}
    </View>
  );
}

/** Which guide step explains a checklist item. */
function stepForPrerequisite(id: LocalModelPrerequisite["id"]): number {
  if (id === "model-available") return 2;
  if (id === "agent-configured") return 3;
  return 1;
}

function LocalModelChecklist({
  runner,
  flow,
  onShowHow,
}: {
  runner: Exclude<LocalModelRunner, "llamacpp">;
  flow: LocalModelController;
  onShowHow: (id: LocalModelPrerequisite["id"]) => void;
}) {
  const recheck = useCallback(() => {
    void flow.check(runner);
  }, [flow, runner]);
  if (!flow.connected) {
    return <Text style={styles.body}>Connect to the host to check this computer.</Text>;
  }
  if (flow.phase === "checking") {
    return (
      <Text style={styles.body} accessibilityLiveRegion="polite">
        Checking this computer...
      </Text>
    );
  }
  return (
    <>
      {flow.prerequisites.map((item) => (
        <RequirementRow key={item.id} item={item} onShowHow={onShowHow} />
      ))}
      {flow.message ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {flow.message}
        </Text>
      ) : null}
      <Button
        variant="secondary"
        onPress={recheck}
        disabled={flow.installing}
        testID="local-model-recheck"
      >
        Check again
      </Button>
    </>
  );
}

/** The one way into local models: their sheet, or the setup guide on a host without a catalog. */
export function useLocalModels(serverId?: string) {
  const supportsCatalog = useHostFeature(serverId, "localModelCatalog");
  const [modelsOpen, setModelsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const showGuide = useCallback(() => setGuideOpen(true), []);
  const closeGuide = useCallback(() => setGuideOpen(false), []);
  const closeModels = useCallback(() => setModelsOpen(false), []);
  const open = useCallback(() => {
    if (supportsCatalog) setModelsOpen(true);
    else setGuideOpen(true);
  }, [supportsCatalog]);
  const sheets = (
    <>
      {modelsOpen && supportsCatalog ? (
        <LocalModelsSheet
          key={`models-${serverId}`}
          serverId={serverId}
          onClose={closeModels}
          onReadSetup={showGuide}
        />
      ) : null}
      {guideOpen ? (
        <AdaptiveModalSheet
          key={`guide-${serverId}`}
          visible
          onClose={closeGuide}
          header={header}
          desktopMaxWidth={900}
          scrollable={false}
          desktopHeight="auto"
          snapPoints={snapPoints}
          contentStyle={styles.sheetBody}
          testID="local-model-guide"
        >
          <LocalModelGuideContent serverId={serverId} onClose={closeGuide} />
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
  return { open, sheets };
}

/** A settings row; the caller supplies the card so it can share one with its neighbours. */
export function LocalModelHelp({ serverId, bordered }: { serverId?: string; bordered?: boolean }) {
  const localModels = useLocalModels(serverId);
  return (
    <>
      <PressHighlight
        style={[settingsStyles.row, bordered ? settingsStyles.rowBorder : null]}
        onPress={localModels.open}
        accessibilityRole="button"
        accessibilityHint="Find, manage, and set up local AI models"
        testID="local-models-entry"
      >
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>Local models</Text>
        </View>
        <RowChevron />
      </PressHighlight>
      {localModels.sheets}
    </>
  );
}

export function LocalModelGuideContent({
  serverId,
  onClose,
}: {
  serverId?: string;
  onClose: () => void;
}) {
  const [runner, setRunner] = useState<LocalModelRunner>("ollama");
  const [stepIndex, setStepIndex] = useState(0);
  const supported = useHostFeature(serverId, "localModelSetup");
  const enabled = Boolean(serverId) && supported;
  const flow = useLocalModelSetup({ serverId, enabled });
  const check = flow.check;
  const steps = useMemo(() => localModelGuideSteps(runner), [runner]);
  const step = steps[stepIndex]!;
  const back = useCallback(() => setStepIndex((index) => Math.max(0, index - 1)), []);
  const next = useCallback(
    () => setStepIndex((index) => Math.min(steps.length - 1, index + 1)),
    [steps.length],
  );
  // Probe once per runner while the sheet is open; the user can re-check on demand.
  useEffect(() => {
    if (enabled && runner !== "llamacpp") void check(runner);
  }, [enabled, runner, check]);
  const showHow = useCallback(
    (id: LocalModelPrerequisite["id"]) => setStepIndex(stepForPrerequisite(id)),
    [],
  );

  return (
    <View style={styles.container}>
      <ScrollView key={`${stepIndex}-${runner}`} style={styles.scroller}>
        <View style={styles.content}>
          <GuideProgress
            current={stepIndex}
            total={steps.length}
            label={`Step ${stepIndex + 1} of ${steps.length} · ${localModelRunnerNames[runner]}`}
          />
          <View style={styles.titleBlock}>
            <Text accessibilityRole="header" style={styles.title}>
              {step.title}
            </Text>
            <Text style={styles.summary}>{step.summary}</Text>
          </View>
          {stepIndex === 0 ? (
            <View style={styles.actions}>
              {(["ollama", "lmstudio", "llamacpp"] as const).map((choice) => (
                <RunnerChoice
                  key={choice}
                  choice={choice}
                  selected={runner === choice}
                  onSelect={setRunner}
                />
              ))}
            </View>
          ) : null}
          {enabled && runner !== "llamacpp" && stepIndex === 0 ? (
            <View style={styles.checklist}>
              <Text style={styles.sectionTitle}>On this computer</Text>
              <LocalModelChecklist runner={runner} flow={flow} onShowHow={showHow} />
            </View>
          ) : null}
          {step.paragraphs.map((paragraph) => (
            <Text key={paragraph} style={styles.body}>
              {paragraph}
            </Text>
          ))}
          {step.instructions?.map((instruction, index) => {
            const screenshot = instruction.screenshot
              ? localModelScreenshots[instruction.screenshot]
              : undefined;
            return (
              <View key={instruction.title} style={styles.instruction}>
                <View style={styles.instructionHead}>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{index + 1}</Text>
                  </View>
                  <View style={styles.instructionText}>
                    <Text style={styles.sectionTitle}>{instruction.title}</Text>
                    <Text style={styles.body}>{instruction.text}</Text>
                  </View>
                </View>
                {instruction.command ? <CommandExample code={instruction.command} /> : null}
                {screenshot ? (
                  <View style={styles.item}>
                    <Image
                      source={screenshot.source}
                      resizeMode="contain"
                      accessibilityLabel={screenshot.alt}
                      style={[styles.screenshot, { aspectRatio: screenshot.aspectRatio }]}
                      testID={`local-model-screenshot-${instruction.screenshot}`}
                    />
                    <Text style={styles.caption}>{instruction.caption}</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
          {step.success ? <SuccessCheck text={step.success} /> : null}
          {step.code ? <ManualConfiguration key={runner} code={step.code} /> : null}
          {step.links?.map((link) => (
            <GuideLink key={link.url} {...link} />
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Text style={styles.upNext}>
          {stepIndex < steps.length - 1 ? `Up next · ${steps[stepIndex + 1]!.title}` : "Last step"}
        </Text>
        {stepIndex > 0 ? (
          <Button variant="outline" onPress={back} testID="local-model-back">
            Back
          </Button>
        ) : null}
        {stepIndex < steps.length - 1 ? (
          <Button variant="default" onPress={next} testID="local-model-next">
            Next
          </Button>
        ) : (
          <Button variant="default" onPress={onClose} testID="local-model-close">
            Close guide
          </Button>
        )}
      </View>
    </View>
  );
}

function GuideProgress({
  current,
  total,
  label,
}: {
  current: number;
  total: number;
  label: string;
}) {
  const value = useMemo(() => ({ min: 1, max: total, now: current + 1 }), [current, total]);
  return (
    <View style={styles.progress}>
      <Text style={styles.progressLabel}>{label}</Text>
      <View
        style={styles.segments}
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={value}
        aria-valuemin={value.min}
        aria-valuemax={value.max}
        aria-valuenow={value.now}
      >
        {Array.from({ length: total }, (_, index) => (
          <View
            key={index}
            style={[styles.segment, index <= current ? styles.segmentDone : null]}
          />
        ))}
      </View>
    </View>
  );
}

function SuccessCheck({ text }: { text: string }) {
  return (
    <View style={styles.success} testID="local-model-success">
      <SuccessIcon />
      <Text style={styles.successText}>
        <Text style={styles.successLead}>Ready for the next step when </Text>
        {text}
      </Text>
    </View>
  );
}

const RowChevron = withUnistyles(ChevronRight, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
}));

const SuccessIcon = withUnistyles(Check, (theme) => ({
  color: theme.colors.statusSuccess,
  size: theme.iconSize.md,
}));

function RunnerChoice({
  choice,
  selected,
  onSelect,
}: {
  choice: LocalModelRunner;
  selected: boolean;
  onSelect: (runner: LocalModelRunner) => void;
}) {
  const choose = useCallback(() => onSelect(choice), [onSelect, choice]);
  const selection = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      variant={selected ? "default" : "outline"}
      accessibilityState={selection}
      onPress={choose}
    >
      {localModelRunnerNames[choice]}
    </Button>
  );
}

function GuideLink({ label, url }: { label: string; url: string }) {
  const [failed, setFailed] = useState(false);
  const open = useCallback(() => {
    setFailed(false);
    void openExternalUrl(url).catch(() => setFailed(true));
  }, [url]);
  return (
    <View style={styles.item}>
      <Button variant="outline" onPress={open}>
        {label}
      </Button>
      {failed ? (
        <Text selectable accessibilityRole="alert" style={styles.body}>
          Could not open your browser. Open {url} manually.
        </Text>
      ) : null}
    </View>
  );
}

function CommandExample({ code }: { code: string }) {
  const [status, setStatus] = useState("");
  const copy = useCallback(() => {
    void copyToClipboard(code).then(
      () => setStatus("Command copied. Run it on your host computer."),
      () =>
        setStatus(
          "Could not copy. Select the command and copy it manually. (PROVIDER_SETUP_FAILED)",
        ),
    );
  }, [code]);
  return (
    <View style={styles.item}>
      <Text selectable style={styles.code}>
        {code}
      </Text>
      <Button variant="outline" onPress={copy}>
        Copy command
      </Button>
      {status ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {status}
        </Text>
      ) : null}
    </View>
  );
}

function ManualConfiguration({ code }: { code: string }) {
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded((value) => !value), []);
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  return (
    <View style={styles.item}>
      <Button variant="outline" onPress={toggle} accessibilityState={accessibilityState}>
        {expanded ? "Hide manual configuration" : "Manual configuration (advanced)"}
      </Button>
      {expanded ? (
        <>
          <Text style={styles.body}>
            For hosts without model management, install OpenCode and edit its global configuration
            at ~/.config/opencode/opencode.json. On Windows, start in %USERPROFILE%, then .config →
            opencode. Create the folder/file if missing; avoid an extra .txt extension.
          </Text>
          <Text style={styles.body}>
            Replace YOUR_MODEL_ID with the runner’s exact model ID. Back up any existing
            configuration and merge this provider entry into its provider object, keeping other
            settings. Use your actual server port. Refresh OpenCode and select the model in Amble
            afterward.
          </Text>
          <ConfigurationExample code={code} />
        </>
      ) : null}
    </View>
  );
}

function ConfigurationExample({ code }: { code: string }) {
  const [status, setStatus] = useState("");
  const copy = useCallback(() => {
    void copyToClipboard(code).then(
      () => setStatus("Example copied. Replace YOUR_MODEL_ID before saving."),
      () =>
        setStatus(
          "Could not copy. Select the example text and copy it manually. (PROVIDER_SETUP_FAILED)",
        ),
    );
  }, [code]);
  return (
    <View style={styles.item}>
      <Text selectable style={styles.code}>
        {code}
      </Text>
      <Button variant="outline" onPress={copy}>
        Copy configuration example
      </Button>
      {status ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {status}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // Grows into a tall phone sheet so a short step keeps Back and Next at the bottom.
  container: { flexGrow: 1, flexShrink: 1, minHeight: 0 },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[SHEET_HORIZONTAL_PADDING_SCALE],
    paddingVertical: theme.spacing[4],
    borderTopWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  instruction: { gap: theme.spacing[3] },
  instructionHead: { flexDirection: "row", gap: theme.spacing[3], alignItems: "flex-start" },
  instructionText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  badge: {
    width: theme.spacing[6],
    height: theme.spacing[6],
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface3,
  },
  badgeText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  titleBlock: { gap: theme.spacing[1] },
  summary: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
  progress: { gap: theme.spacing[2] },
  progressLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  segments: { flexDirection: "row", gap: theme.spacing[1] },
  segment: {
    flex: 1,
    height: 4,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface3,
  },
  segmentDone: { backgroundColor: theme.colors.accent },
  success: {
    flexDirection: "row",
    gap: theme.spacing[2],
    alignItems: "flex-start",
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.statusSuccessTint,
  },
  successText: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
  successLead: { fontWeight: theme.fontWeight.semibold },
  upNext: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 120,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  // Bundled assets supply an intrinsic height; size it from the displayed width instead.
  screenshot: { width: "100%", height: "auto" },
  caption: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  scroller: { flexGrow: 1, flexShrink: 1, minHeight: 0 },
  // The guide draws its own scroller and footer, so the sheet's inset would double theirs.
  sheetBody: { padding: 0, gap: 0 },
  content: {
    paddingHorizontal: theme.spacing[SHEET_HORIZONTAL_PADDING_SCALE],
    paddingVertical: theme.spacing[4],
    gap: theme.spacing[4],
  },
  item: { gap: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
  code: {
    color: theme.colors.foreground,
    backgroundColor: theme.colors.surface2,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  checklist: { gap: theme.spacing[3] },
  req: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexWrap: "wrap",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  reqLabel: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 120,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  reqStatus: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
