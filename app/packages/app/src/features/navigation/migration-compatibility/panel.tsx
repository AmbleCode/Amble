import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { AgentRuntimeInfo, ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { migrationCompatibilityCopy as copy } from "./copy";
import {
  openMigrationCompatibility,
  type CompatibilityInputs,
  type CompatibilityState,
} from "./model";
import type { DiscoveredConfiguration } from "./discovery";
import { summarizeProviderCompatibility, type ProviderCompatibility } from "./provider";
import { readRuntimeEvidence, type RuntimeEvidence } from "./runtime";
import { runtimeSkillKey } from "./components";

export interface MigrationCompatibilityPanelProps extends CompatibilityInputs {
  projectName: string;
  providerSnapshot?: ProviderSnapshotEntry | null;
  runtimeInfo?: AgentRuntimeInfo | null;
  onOpenFile?: (relativePath: string) => void;
  onOpenTools?: () => void;
  onOpenAgentSoftware?: () => void;
}
type CopyKey = keyof typeof copy;
type Translate = (key: CopyKey, values?: Record<string, string>) => string;

function useCompatibilityCopy(): Translate {
  const { t } = useTranslation();
  return useCallback(
    (key, values) =>
      t(`projectContext.compatibility.${key}`, { defaultValue: copy[key], ...values }),
    [t],
  );
}

function scanLabel(state: CompatibilityState): CopyKey {
  if (state.pending) return "scanning";
  return state.report ? "refresh" : "scan";
}

/** Composition controls visibility and developer authorization; the host authorizes every read. */
export function MigrationCompatibilityPanel(props: MigrationCompatibilityPanelProps) {
  if (!props.active) return null;
  return <OpenCompatibilityPanel key={`${props.scopeKey}:${props.cwd}`} {...props} />;
}

function OpenCompatibilityPanel(props: MigrationCompatibilityPanelProps) {
  const { client, cwd, scopeKey, active, projectName, providerSnapshot, runtimeInfo } = props;
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const translate = useCompatibilityCopy();
  const inputs = useMemo(
    () => ({ client, cwd, scopeKey, active }),
    [client, cwd, scopeKey, active],
  );
  const [model] = useState(() => openMigrationCompatibility(inputs));
  useEffect(() => {
    model.activate();
    return () => model.close();
  }, [model]);
  useEffect(() => model.applyInputs(inputs), [model, inputs]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const scan = useCallback(() => void model.scan(), [model]);
  const provider = useMemo(
    () => summarizeProviderCompatibility(providerSnapshot, runtimeInfo),
    [providerSnapshot, runtimeInfo],
  );
  const evidence =
    providerSnapshot?.provider === runtimeInfo?.provider ? readRuntimeEvidence(runtimeInfo) : null;
  return (
    <View style={styles.panel} testID="migration-compatibility">
      <View style={styles.section}>
        <Text style={styles.title}>{translate("title")}</Text>
        <Text style={styles.body}>{translate("scope", { project: projectName })}</Text>
        <Text style={styles.body}>{translate("explanation")}</Text>
        <Button size={size} onPress={scan} disabled={!model.canScan()} loading={state.pending}>
          {translate(scanLabel(state))}
        </Button>
        {!client ? <Text style={styles.body}>{translate("unavailable")}</Text> : null}
        {!cwd.trim() ? <Text style={styles.body}>{translate("missingWorkspace")}</Text> : null}
      </View>
      <ProviderDetails
        provider={provider}
        engineVersion={evidence?.engineVersion}
        translate={translate}
      />
      <DiscoveryDetails state={state} onOpenFile={props.onOpenFile} translate={translate} />
      <View style={styles.section}>
        <Text style={styles.subtitle}>{translate(evidence ? "runtimeTitle" : "loaded")}</Text>
        {evidence ? (
          <>
            {!client ? <Text style={styles.body}>{translate("runtimeOffline")}</Text> : null}
            <Text style={styles.body}>{translate("runtimeAt", { time: evidence.observedAt })}</Text>
            <Text style={styles.body}>{translate("runtimeHistory")}</Text>
            <Text style={styles.body}>
              {translate(
                evidence.instructions.status === "reported" ? "runtimeReported" : "runtimeUnknown",
              )}
            </Text>
            {evidence.instructions.sources.map((source) => (
              <Text key={`${source.scope}:${source.label}`} style={styles.body}>
                {source.label}
              </Text>
            ))}
            {evidence.instructions.status === "reported" &&
            evidence.instructions.sources.length === 0 ? (
              <Text style={styles.body}>{translate("runtimeEmpty")}</Text>
            ) : null}
            <Text style={styles.subtitle}>{translate("toolEvidence")}</Text>
            {evidence.configuredTools.length ? (
              <Text style={styles.body}>
                {translate("configuredTools", { names: evidence.configuredTools.join(", ") })}
              </Text>
            ) : null}
            {evidence.tools.map((tool) => (
              <Text key={tool.name} style={styles.body}>
                {translate(tool.outcome === "succeeded" ? "toolSucceeded" : "toolFailed", {
                  name: tool.name,
                  time: tool.observedAt,
                })}
              </Text>
            ))}
            {!evidence.tools.length ? (
              <Text style={styles.body}>{translate("toolUnreported")}</Text>
            ) : null}
            <Text style={styles.body}>{translate("toolHistory")}</Text>
            <RuntimeComponentDetails evidence={evidence} translate={translate} />
            <Text style={styles.body}>{translate("runtimeLimits")}</Text>
          </>
        ) : (
          <Text style={styles.body}>{translate("loadedHint")}</Text>
        )}
        <Text style={styles.body}>{translate("boundary")}</Text>
        <View style={styles.actions}>
          {props.onOpenTools ? (
            <Button variant="ghost" size={size} onPress={props.onOpenTools}>
              {translate("tools")}
            </Button>
          ) : null}
          {props.onOpenAgentSoftware ? (
            <Button variant="ghost" size={size} onPress={props.onOpenAgentSoftware}>
              {translate("software")}
            </Button>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function RuntimeComponentDetails({
  evidence,
  translate,
}: {
  evidence: RuntimeEvidence;
  translate: Translate;
}) {
  const components = evidence.components;
  const skillReport = components?.skills;
  return (
    <>
      {components?.settingSources?.length ? (
        <Text style={styles.body}>
          {translate("settingSources", { sources: components.settingSources.join(", ") })}
        </Text>
      ) : null}
      {components?.reportedTools?.length ? (
        <Text style={styles.body}>
          {translate("reportedTools", { names: components.reportedTools.join(", ") })}
        </Text>
      ) : null}
      <Text style={styles.subtitle}>{translate("nativeSkills")}</Text>
      {skillReport ? (
        <>
          <Text style={styles.body}>{translate("skillsAt", { time: skillReport.observedAt })}</Text>
          {skillReport.entries.length ? (
            skillReport.entries.map((skill) => (
              <View key={runtimeSkillKey(skill)}>
                <Text style={styles.body}>
                  {translate(skillStateLabel(skill.enabled), { name: skill.name })}
                </Text>
                {skill.source ? (
                  <Text style={styles.body}>
                    {translate("skillSource", { source: skill.source.label })}
                  </Text>
                ) : null}
              </View>
            ))
          ) : (
            <Text style={styles.body}>{translate("skillsEmpty")}</Text>
          )}
        </>
      ) : (
        <Text style={styles.body}>{translate("skillsUnknown")}</Text>
      )}
      {components?.skillInvocations.map((skill) => (
        <Text key={skill.name} style={styles.body}>
          {translate("skillInvoked", { name: skill.name, time: skill.observedAt })}
        </Text>
      ))}
      <Text style={styles.body}>{translate("skillInvocationHint")}</Text>
      <Text style={styles.subtitle}>{translate("nativeHooks")}</Text>
      {components?.configuredHookEvents ? (
        <Text style={styles.body}>
          {components.configuredHookEvents.length
            ? translate("hookConfigured", {
                events: components.configuredHookEvents.join(", "),
              })
            : translate("hookConfiguredEmpty")}
        </Text>
      ) : null}
      {components?.hookEvents.length ? (
        components.hookEvents.map((hook) => (
          <Text key={hook.event} style={styles.body}>
            {translate(hookOutcomeKeys[hook.outcome], { event: hook.event, time: hook.observedAt })}
          </Text>
        ))
      ) : (
        <Text style={styles.body}>{translate("hooksUnknown")}</Text>
      )}
    </>
  );
}

const hookOutcomeKeys = {
  started: "hookStarted",
  succeeded: "hookSucceeded",
  failed: "hookFailed",
  cancelled: "hookCancelled",
} as const;

const readinessKeys: Record<ProviderCompatibility["status"], CopyKey> = {
  ready: "providerReady",
  notInstalled: "providerNotInstalled",
  disabled: "providerDisabled",
  unavailable: "providerUnavailable",
  unknown: "providerUnreported",
};
const toolKeys: Record<ProviderCompatibility["tools"], CopyKey> = {
  supported: "toolsSupported",
  unsupported: "toolsUnsupported",
  unknown: "toolsUnknown",
};

function ProviderDetails({
  provider,
  engineVersion,
  translate,
}: {
  provider: ProviderCompatibility;
  engineVersion?: string;
  translate: Translate;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.subtitle}>{translate("selectedProvider")}</Text>
      <Text style={styles.body}>{provider.label ?? translate("providerUnknown")}</Text>
      <Text style={styles.body}>{translate(readinessKeys[provider.status])}</Text>
      {provider.model ? (
        <Text style={styles.body}>{translate("model", { model: provider.model })}</Text>
      ) : null}
      {provider.mode ? (
        <Text style={styles.body}>{translate("mode", { mode: provider.mode })}</Text>
      ) : null}
      <Text style={styles.body}>
        {engineVersion
          ? translate("runtimeVersion", { version: engineVersion })
          : translate("version")}
      </Text>
      <Text style={styles.body}>{translate(toolKeys[provider.tools])}</Text>
    </View>
  );
}

function DiscoveryDetails({
  state,
  onOpenFile,
  translate,
}: {
  state: CompatibilityState;
  onOpenFile?: MigrationCompatibilityPanelProps["onOpenFile"];
  translate: Translate;
}) {
  if (!state.report) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.subtitle}>{translate("filesTitle")}</Text>
      {state.stale ? <Text style={styles.body}>{translate("stale")}</Text> : null}
      {state.report.files.map((file) => (
        <ConfigurationRow
          key={file.path}
          file={file}
          onOpenFile={onOpenFile}
          translate={translate}
        />
      ))}
      {state.report.files.length === 0 && state.report.issues.length === 0 ? (
        <Text style={styles.body}>{translate("empty")}</Text>
      ) : null}
      {state.report.issues.map((issue) => (
        <Text key={issue.path} style={styles.body} accessibilityRole="alert">
          {translate("notChecked", { path: issue.path })}
        </Text>
      ))}
      {state.report.limited ? <Text style={styles.body}>{translate("incomplete")}</Text> : null}
    </View>
  );
}

function ConfigurationRow({
  file,
  onOpenFile,
  translate,
}: {
  file: DiscoveredConfiguration;
  onOpenFile?: MigrationCompatibilityPanelProps["onOpenFile"];
  translate: Translate;
}) {
  const open = useCallback(() => onOpenFile?.(file.path), [onOpenFile, file.path]);
  const compact = useIsCompactFormFactor();
  return (
    <View style={styles.fileRow}>
      <View style={styles.fileText}>
        <Text style={styles.filePath}>{file.path}</Text>
        <Text style={styles.body}>{translate("found")}</Text>
        <Text style={styles.body}>
          {translate("rowDetail", {
            kind: translate(file.kind),
            origin: translate(file.origin),
            scope: translate("workspace"),
          })}
        </Text>
      </View>
      {onOpenFile ? (
        <Button
          size={compact ? "md" : "sm"}
          variant="ghost"
          onPress={open}
          accessibilityLabel={translate("openNamed", { path: file.path })}
        >
          {translate("open")}
        </Button>
      ) : null}
    </View>
  );
}

function skillStateLabel(enabled: boolean | null) {
  if (enabled === true) return "skillEnumerated";
  if (enabled === false) return "skillDisabled";
  return "skillEnableUnknown";
}

const styles = StyleSheet.create((theme) => ({
  panel: { gap: theme.spacing[6], padding: theme.spacing[4], minWidth: 0 },
  section: { gap: theme.spacing[3], minWidth: 0 },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  subtitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  fileRow: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  fileText: { gap: theme.spacing[1], minWidth: 0, flex: 1 },
  filePath: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
  },
  actions: { gap: theme.spacing[2], flexDirection: "row", flexWrap: "wrap" },
}));
