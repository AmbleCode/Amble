import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { AutomationRecipesModel } from "./model";
import {
  researchChannels,
  type ResearchBrief,
  type ResearchChannelId,
  type ResearchDepth,
  type ResearchPort,
  type ResearchRecommendation,
  type ResearchSourceReference,
} from "./research";

type Copy = (key: string, value: string) => string;

export function ResearchFirstEditor({
  model,
  port,
  active,
  applying,
  copy,
}: {
  model: AutomationRecipesModel;
  port: ResearchPort | null;
  active: boolean;
  applying: boolean;
  copy: Copy;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const [open, setOpen] = useState(false);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const disabled = !active || applying;
  useEffect(() => () => model.cancelResearch(), [model]);
  const toggle = useCallback(() => {
    if (open) model.cancelResearch();
    setOpen(!open);
  }, [open, model]);
  const changeQuery = useCallback((query: string) => model.setResearchBrief({ query }), [model]);
  const changeDepth = useCallback(
    (depth: ResearchDepth) => model.setResearchBrief({ depth }),
    [model],
  );
  const changeRecommendation = useCallback(
    (value: ResearchRecommendation | "none") =>
      model.setResearchBrief({ recommendation: value === "none" ? null : value }),
    [model],
  );
  const changeRationale = useCallback(
    (rationale: string) => model.setResearchBrief({ rationale }),
    [model],
  );
  const changeManualSources = useCallback(
    (text: string) =>
      model.setResearchBrief({
        manualSources: text
          .split("\n")
          .map((source) => source.trim())
          .filter(Boolean),
      }),
    [model],
  );
  const disclosureState = useMemo(() => ({ expanded: open }), [open]);
  const depthOptions = useMemo<{ id: string; value: ResearchDepth; label: string }[]>(
    () => [
      { id: "quick", value: "quick", label: copy("researchPathQuick", "Quick path") },
      { id: "standard", value: "standard", label: copy("researchPathStandard", "Standard path") },
    ],
    [copy],
  );
  const recommendationOptions = useMemo<
    { id: string; value: ResearchRecommendation | "none"; label: string }[]
  >(
    () => [
      {
        id: "adopt",
        value: "adopt",
        label: copy("researchRecommendAdopt", "Adopt existing"),
      },
      {
        id: "extend",
        value: "extend",
        label: copy("researchRecommendExtend", "Extend existing"),
      },
      { id: "build", value: "build", label: copy("researchRecommendBuild", "Build new") },
      {
        id: "none",
        value: "none",
        label: copy("researchRecommendNone", "No recommendation"),
      },
    ],
    [copy],
  );
  const research = state.research;
  const selectedDepth = useMemo(
    () => depthOptions.find((option) => option.value === research.depth) ?? null,
    [depthOptions, research.depth],
  );
  const selectedRecommendation = useMemo(
    () =>
      research.recommendation
        ? (recommendationOptions.find((option) => option.value === research.recommendation) ?? null)
        : null,
    [recommendationOptions, research.recommendation],
  );
  return (
    <View style={styles.container} testID="research-first">
      <View style={styles.actions}>
        <Button
          size={size}
          variant="outline"
          disabled={disabled}
          onPress={toggle}
          accessibilityState={disclosureState}
          style={styles.disclosureButton}
          textStyle={styles.disclosureText}
        >
          {open
            ? copy("researchNotesHide", "Hide research notes")
            : copy("researchNotes", "Research notes")}
        </Button>
      </View>
      {open && (
        <View style={styles.container}>
          <Text style={styles.body}>
            {copy(
              "researchIntro",
              "Optional notes for the research request. Existing project, tool and package owners remain the only sources of evidence.",
            )}
          </Text>
          <Field label={copy("researchTopic", "Research topic")}>
            <FormTextInput
              initialValue={research.query}
              onChangeText={changeQuery}
              editable={!disabled}
              size={size}
              accessibilityLabel={copy("researchTopic", "Research topic")}
            />
          </Field>
          {port && !research.query.trim() && (
            <Text style={styles.body}>
              {copy("researchTopicRequired", "Enter a research topic before inspecting a channel.")}
            </Text>
          )}
          <SelectField<ResearchDepth>
            label={copy("researchPath", "Research path")}
            value={research.depth}
            selectedDisplay={selectedDepth}
            options={depthOptions}
            onChange={changeDepth}
            placeholder={copy("researchPathQuick", "Quick path")}
            emptyText={copy("researchEmpty", "No options")}
            disabled={disabled}
            size={size}
            compactMode="popover"
            triggerTestID="research-path-selector"
          />
          {!port && (
            <Text style={styles.body}>
              {copy(
                "researchPortUnavailable",
                "Channel inspection is not connected on this computer. Channels stay not checked; record sources below or in the editable request.",
              )}
            </Text>
          )}
          {researchChannels.map((channel) => (
            <ResearchChannelRow
              key={channel.id}
              channel={channel}
              research={research}
              model={model}
              copy={copy}
              port={port}
              busy={state.researchBusy}
              disabled={disabled}
              size={size}
              active={active && !applying}
            />
          ))}
          <SelectField<ResearchRecommendation | "none">
            label={copy("researchRecommendation", "Recommendation")}
            value={research.recommendation ?? "none"}
            selectedDisplay={selectedRecommendation}
            options={recommendationOptions}
            onChange={changeRecommendation}
            placeholder={copy("researchChooseRecommendation", "Choose adopt, extend or build")}
            emptyText={copy("researchEmpty", "No options")}
            disabled={disabled}
            size={size}
            compactMode="popover"
            triggerTestID="research-recommendation-selector"
          />
          <Field label={copy("researchRationale", "Recommendation reason")}>
            <FormTextInput
              key={`rationale-${state.researchVersion}`}
              initialValue={research.rationale}
              onChangeText={changeRationale}
              editable={!disabled}
              multiline
              size={size}
              accessibilityLabel={copy("researchRationale", "Recommendation reason")}
            />
          </Field>
          <Field label={copy("researchManualSources", "Additional sources (one per line)")}>
            <FormTextInput
              key={`manual-sources-${state.researchVersion}`}
              initialValue={research.manualSources.join("\n")}
              onChangeText={changeManualSources}
              editable={!disabled}
              multiline
              size={size}
              accessibilityLabel={copy(
                "researchManualSources",
                "Additional sources (one per line)",
              )}
            />
          </Field>
          <View style={styles.actions}>
            <Button size={size} variant="ghost" disabled={disabled} onPress={model.clearResearch}>
              {copy("researchClear", "Clear research notes")}
            </Button>
          </View>
        </View>
      )}
      {state.researchError && (
        <Text accessibilityRole="alert" style={styles.body}>
          {state.researchError}
        </Text>
      )}
    </View>
  );
}

function ResearchChannelRow({
  channel,
  research,
  model,
  copy,
  port,
  busy,
  disabled,
  size,
  active,
}: {
  channel: (typeof researchChannels)[number];
  research: ResearchBrief;
  model: AutomationRecipesModel;
  copy: Copy;
  port: ResearchPort | null;
  busy: ResearchChannelId | null;
  disabled: boolean;
  size: "sm" | "md";
  active: boolean;
}) {
  const current = research.channels[channel.id];
  const label = copy(channel.labelKey, channel.label);
  const inspect = useCallback(() => {
    void model.inspectResearchChannel(channel.id, port, active);
  }, [model, channel.id, port, active]);
  return (
    <View style={styles.row}>
      <Text style={styles.heading}>{label}</Text>
      <Text style={styles.body}>{copy(channel.hintKey, channel.hint)}</Text>
      <Text style={styles.body}>
        {copy("researchAvailability", "Availability")}:{" "}
        {availabilityLabel(current.availability, copy)} · {copy("researchCoverage", "Coverage")}:{" "}
        {coverageLabel(current.coverage, copy)} · {originLabel(current.origin, copy)}
      </Text>
      {current.query && (
        <Text style={styles.body}>
          {copy("researchSearch", "Search")}: {current.query}
        </Text>
      )}
      {current.availability === "unchecked" && (
        <Text style={styles.body}>
          {copy(
            "researchUnknownChannel",
            "Not checked. Treat this channel as unknown, not as evidence that no existing option exists.",
          )}
        </Text>
      )}
      {current.availability === "unavailable" && (
        <Text style={styles.body}>
          {copy(
            "researchUnavailableChannel",
            "Unavailable. Do not treat this as no existing option.",
          )}
        </Text>
      )}
      {current.availability === "unsupported" && (
        <Text style={styles.body}>
          {copy(
            "researchUnsupportedChannel",
            "Unsupported by the existing owner. Record the limitation.",
          )}
        </Text>
      )}
      {current.sources.length > 0 && (
        <View style={styles.sources}>
          <Text style={styles.heading}>{copy("researchSources", "Sources")}</Text>
          {current.sources.map((source) => (
            <ResearchSourceRow
              key={source.id}
              source={source}
              excluded={research.excludedSources.includes(source.id)}
              model={model}
              copy={copy}
              size={size}
              disabled={disabled}
            />
          ))}
        </View>
      )}
      {current.gaps.length > 0 && (
        <Text style={styles.body}>
          {copy("researchGaps", "Gaps")}: {current.gaps.join(" · ")}
        </Text>
      )}
      <View style={styles.actions}>
        {port && (
          <Button
            size={size}
            variant="outline"
            disabled={disabled || !!busy || !research.query.trim()}
            onPress={inspect}
          >
            {busy === channel.id
              ? copy("researchInspecting", "Inspecting…")
              : `${copy("researchInspect", "Inspect")} ${label}`}
          </Button>
        )}
      </View>
    </View>
  );
}

function ResearchSourceRow({
  source,
  excluded,
  model,
  copy,
  size,
  disabled,
}: {
  source: ResearchSourceReference;
  excluded: boolean;
  model: AutomationRecipesModel;
  copy: Copy;
  size: "sm" | "md";
  disabled: boolean;
}) {
  const toggle = useCallback(() => model.toggleResearchSource(source.id), [model, source.id]);
  return (
    <View style={styles.source}>
      <Text selectable style={styles.body}>
        {source.label} [{source.id}] · {source.kind}
        {source.revision ? ` · revision ${source.revision}` : ""}
        {source.url ? ` · ${source.url}` : ""}
      </Text>
      <Button
        size={size}
        variant="ghost"
        disabled={disabled}
        accessibilityLabel={`${excluded ? "Include" : "Exclude"} source ${source.label}`}
        onPress={toggle}
      >
        {excluded
          ? copy("researchIncludeSource", "Include in request")
          : copy("researchExcludeSource", "Exclude from request")}
      </Button>
    </View>
  );
}

function availabilityLabel(
  availability: "unchecked" | "available" | "unsupported" | "unavailable",
  copy: Copy,
) {
  if (availability === "available") return copy("researchAvailable", "Available");
  if (availability === "unsupported") return copy("researchUnsupported", "Unsupported");
  if (availability === "unavailable") return copy("researchUnavailable", "Unavailable");
  return copy("researchUnchecked", "Not checked");
}

function coverageLabel(coverage: "none" | "partial" | "complete", copy: Copy) {
  if (coverage === "complete") return copy("researchCoverageComplete", "Complete");
  if (coverage === "partial") return copy("researchCoveragePartial", "Partial");
  return copy("researchCoverageNone", "None");
}

function originLabel(origin: "inspection" | "manual" | null, copy: Copy) {
  if (origin === "inspection") return copy("researchOriginInspection", "reported by inspection");
  if (origin === "manual") return copy("researchOriginManual", "recorded manually");
  return copy("researchOriginNone", "not inspected");
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[3] },
  row: {
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
  sources: { gap: theme.spacing[2] },
  source: { gap: theme.spacing[1] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  disclosureButton: { maxWidth: "100%" },
  disclosureText: { flexShrink: 1 },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
