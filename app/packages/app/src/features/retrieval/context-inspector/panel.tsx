import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  discoverProjectConfiguration,
  type CompatibilityReport,
  type MigrationCompatibilityClient,
  type RuntimeEvidence,
} from "@/features/navigation/migration-compatibility";
import type { ContextInspection } from "./model";

interface InspectorProps {
  inspection: ContextInspection;
  client?: MigrationCompatibilityClient | null;
  cwd?: string;
  active?: boolean;
}
function useCopy() {
  const { t } = useTranslation();
  return useCallback(
    (key: string, value: string) => t(`contextInspector.${key}`, { defaultValue: value }),
    [t],
  );
}
export function ContextInspectorPanel({ inspection, client, cwd, active = true }: InspectorProps) {
  return (
    <View style={styles.container} testID="context-inspector">
      <RuntimeIdentity inspection={inspection} />
      <InstructionEvidence evidence={inspection.evidence} />
      <ProjectDiscovery client={client} cwd={cwd} active={active} />
      <SkillsEvidence evidence={inspection.evidence} />
      <ToolsEvidence evidence={inspection.evidence} />
      <MemoryEvidence inspection={inspection} />
    </View>
  );
}
function RuntimeIdentity({ inspection }: Pick<InspectorProps, "inspection">) {
  const copy = useCopy();
  const { evidence } = inspection;
  return (
    <>
      <Text style={styles.heading}>{copy("title", "Context inspector")}</Text>
      <Text selectable style={styles.text}>
        {copy("provider", "Provider")}: {inspection.provider ?? copy("unknown", "Unknown")} ·{" "}
        {copy("model", "Model")}: {inspection.model ?? copy("unknown", "Unknown")} (
        {copy(inspection.modelSource, modelSourceCopy[inspection.modelSource])})
      </Text>
      {evidence ? (
        <Text style={styles.body}>
          {copy("observed", "Last runtime observation")}: {evidence.observedAt}
          {evidence.engineVersion ? ` · ${evidence.engineVersion}` : ""}
        </Text>
      ) : (
        <Text style={styles.body}>
          {copy(
            "unavailable",
            "Runtime context evidence is unavailable for this conversation or host version.",
          )}
        </Text>
      )}
    </>
  );
}
function InstructionEvidence({ evidence }: { evidence: RuntimeEvidence | null }) {
  const copy = useCopy();
  const components = evidence?.components;
  return (
    <>
      <Text style={styles.heading}>{copy("instructions", "Instructions")}</Text>
      {evidence?.instructions.status === "reported" ? (
        <>
          <Text style={styles.body}>
            {copy(
              "reported",
              "Provider-reported sources; loading and per-file token counts are not reported.",
            )}
          </Text>
          {evidence.instructions.sources.length ? (
            evidence.instructions.sources.map((source) => (
              <Text selectable key={`${source.scope}:${source.label}`} style={styles.text}>
                {source.label} ·{" "}
                {source.scope === "project"
                  ? copy("project", "project")
                  : copy("external", "external")}
              </Text>
            ))
          ) : (
            <Text style={styles.body}>
              {copy("emptyInstructions", "The provider reported an empty source list.")}
            </Text>
          )}
        </>
      ) : (
        <Text style={styles.body}>
          {copy(
            "unknownInstructions",
            "Loaded instruction sources are unknown. Configuration files alone do not prove loading.",
          )}
        </Text>
      )}
      {components?.settingSources ? (
        <Text style={styles.body}>
          {copy("settingSources", "Configured settings scopes")}:{" "}
          {components.settingSources.join(", ") || copy("none", "None reported")}
        </Text>
      ) : null}
    </>
  );
}
function ProjectDiscovery({
  client,
  cwd,
  active = true,
}: Pick<InspectorProps, "client" | "cwd" | "active">) {
  const copy = useCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [report, setReport] = useState<CompatibilityReport | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const identity = useRef({ client, cwd, active });
  identity.current = { client, cwd, active };
  useEffect(() => {
    const owner = request;
    owner.current++;
    setReport(null);
    setBusy(false);
    return () => {
      owner.current++;
    };
  }, [client, cwd, active]);
  const scan = useCallback(async () => {
    if (!active || !client || !cwd || busy) return;
    const current = ++request.current;
    const isCurrent = () =>
      current === request.current &&
      identity.current.client === client &&
      identity.current.cwd === cwd &&
      identity.current.active;
    setBusy(true);
    const next = await discoverProjectConfiguration(client, cwd, isCurrent);
    if (!isCurrent()) return;
    setReport(next);
    setBusy(false);
  }, [active, client, cwd, busy]);
  return client && cwd ? (
    <>
      <Button size={size} variant="outline" disabled={!active || busy} onPress={scan}>
        {busy ? copy("scanning", "Scanning…") : copy("scan", "Discover project context files")}
      </Button>
      {report ? (
        <View style={styles.container}>
          <Text style={styles.body}>
            {copy("discovery", "Discovered files, not evidence of runtime loading")}
          </Text>
          {report.files.map((file) => (
            <Text key={file.path} style={styles.text} selectable>
              {file.path} · {file.kind}
            </Text>
          ))}
          {!report.files.length ? (
            <Text style={styles.body}>
              {copy(
                "emptyDiscovery",
                "No supported context files found in the checked directories.",
              )}
            </Text>
          ) : null}
          {report.issues.length || report.limited ? (
            <Text style={styles.body} accessibilityRole="alert">
              {copy(
                "partial",
                "Discovery is incomplete. Some directories were unavailable or the scan limit was reached.",
              )}
            </Text>
          ) : null}
        </View>
      ) : null}
    </>
  ) : null;
}
function SkillsEvidence({ evidence }: { evidence: RuntimeEvidence | null }) {
  const copy = useCopy();
  const components = evidence?.components;
  return (
    <>
      <Text style={styles.heading}>{copy("skills", "Skills")}</Text>
      {components?.skills ? (
        <>
          <Text style={styles.body}>
            {copy(
              "skillsHint",
              "Discovered by the provider; enabled does not establish loading or invocation.",
            )}
          </Text>
          {components.skills.entries.length ? (
            uniqueSkills(components.skills.entries).map((skill) => (
              <Text selectable key={skillKey(skill)} style={styles.text}>
                {skill.name} · {copy(...skillEnablement(skill.enabled))}
                {skill.source ? ` · ${skill.source.label}` : ""}
              </Text>
            ))
          ) : (
            <Text style={styles.body}>{copy("none", "None reported")}</Text>
          )}
        </>
      ) : (
        <Text style={styles.body}>
          {copy("skillsUnknown", "Available and loaded skills are unknown.")}
        </Text>
      )}
      {components?.skillInvocations.map((skill) => (
        <Text key={skill.name} style={styles.body}>
          {copy("invoked", "Observed invocation")}: {skill.name} · {skill.observedAt}
        </Text>
      ))}
    </>
  );
}
function ToolsEvidence({ evidence }: { evidence: RuntimeEvidence | null }) {
  const copy = useCopy();
  const components = evidence?.components;
  return (
    <>
      <Text style={styles.heading}>{copy("tools", "Tools")}</Text>
      <Text style={styles.body}>
        {copy("configuredTools", "Configured tool servers")}:{" "}
        {evidence?.configuredTools.length
          ? evidence.configuredTools.join(", ")
          : copy("noneKnown", "None known; availability unknown")}
      </Text>
      {components?.reportedTools ? (
        <Text selectable style={styles.body}>
          {copy("reportedTools", "Provider-reported tools")}:{" "}
          {components.reportedTools.join(", ") || copy("none", "None reported")}
        </Text>
      ) : null}
      {evidence?.tools.map((tool) => (
        <Text key={tool.name} style={styles.body}>
          {tool.name} · {tool.outcome} · {tool.observedAt}
        </Text>
      ))}
      <Text style={styles.body}>
        {copy(
          "toolHistory",
          "Observed tool outcomes are historical, not current connection or permission checks.",
        )}
      </Text>
    </>
  );
}
function MemoryEvidence({ inspection }: Pick<InspectorProps, "inspection">) {
  const copy = useCopy();
  return (
    <>
      <Text style={styles.heading}>{copy("memory", "Memory and handoff")}</Text>
      <Text style={styles.body}>
        {copy(
          "memoryHint",
          "Project decisions and selected documents enter a request only through explicit recall in Memory or Knowledge. Native provider memory contents and per-entry loading are unknown.",
        )}
      </Text>
      <Text style={styles.body}>
        {inspection.handoffState
          ? `${copy("handoff", "Host-recorded conversation handoff")}: ${copy(`handoffState.${inspection.handoffState}`, ({ preparing: "preparing", creating: "creating a fresh context", failed: "needs review", continued: "continued in another conversation", continued_here: "continued here with a fresh context and handoff summary", canceled: "canceled" } as Record<string, string>)[inspection.handoffState]!)}`
          : copy("handoffUnknown", "No Amble handoff state is recorded for this conversation.")}
      </Text>
      <Text style={styles.body}>
        {inspection.compaction
          ? `${copy("compaction", "Last visible compaction")}: ${inspection.compaction.status} · ${inspection.compaction.timestamp}`
          : copy(
              "compactionUnknown",
              "No compaction event is present in the visible conversation history.",
            )}
      </Text>
    </>
  );
}
const modelSourceCopy = {
  runtime: "reported by runtime",
  configured: "configured",
  unknown: "Unknown",
};
type SkillEntry = NonNullable<
  NonNullable<RuntimeEvidence["components"]>["skills"]
>["entries"][number];
function skillKey(skill: SkillEntry) {
  return `${skill.name}:${skill.source?.scope}:${skill.source?.label}:${skill.enabled}`;
}
function uniqueSkills(entries: readonly SkillEntry[]) {
  return [...new Map(entries.map((entry) => [skillKey(entry), entry])).values()];
}
function skillEnablement(enabled: boolean | null): [string, string] {
  if (enabled === true) return ["enabled", "enabled"];
  if (enabled === false) return ["disabled", "disabled"];
  return ["enablementUnknown", "enablement unknown"];
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[3], minWidth: 0 },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
