// Behaviour adapted from the agent-importers plugin in
// NousResearch/hermes-official-plugins (MIT). See legal/licenses/hermes-official-plugins-2fadff8-MIT.txt.
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { ScrollableCodeSurface } from "@/components/ui/scrollable-code-surface";
import { Switch } from "@/components/ui/switch";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import type {
  AgentSetupScanResult,
  AgentSetupSkill,
  AgentSetupSource,
} from "@getpaseo/protocol/agent-setup-import";
import type {
  SetupImportPreview,
  SetupImportRequest,
  SetupImportResult,
} from "@getpaseo/protocol/setup-import";
import type { ProjectMemoryClient } from "../project-memory/repository";
import { projectBriefRepository } from "../project-memory/repository";
import {
  openAgentImport,
  type AgentImportModel,
  type AgentImportPorts,
  type AgentImportState,
  type MemoryPlanRow,
  type SkillPlanRow,
} from "./model";

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});

const SOURCE_LABEL: Record<AgentSetupSource, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
};

const skillCountLabel = (count: number) => `${count} skill${count === 1 ? "" : "s"}`;

function ImportProgress({ children }: { children: string }) {
  return (
    <View style={styles.progress} accessibilityLiveRegion="polite">
      <ThemedLoadingSpinner uniProps={foregroundMutedColorMapping} />
      <Text style={settingsStyles.rowHint}>{children}</Text>
    </View>
  );
}

function ImportStatus({
  children,
  tone = "neutral",
}: {
  children: string;
  tone?: "neutral" | "success" | "warning" | "danger";
}) {
  return <Text style={[styles.status, styles[tone]]}>{children}</Text>;
}

interface AgentImportRpc {
  scanAgentSetup?(sources: readonly AgentSetupSource[]): Promise<AgentSetupScanResult>;
  previewSetupImport?(request: SetupImportRequest): Promise<SetupImportPreview>;
  applySetupImport?(
    request: SetupImportRequest,
    expectedRevision: string,
    acknowledgeScan?: boolean,
  ): Promise<SetupImportResult>;
}
type AgentImportClient = ProjectMemoryClient & Partial<AgentImportRpc>;

export function AgentImportSection({
  serverId,
  projectId,
  cwd,
  client,
  active,
}: {
  serverId: string;
  projectId?: string;
  cwd: string;
  client: ProjectMemoryClient | null;
  active: boolean;
}) {
  const supported = useHostFeature(serverId, "agentSetupImport");
  const canManage =
    useSessionStore((state) => state.sessions[serverId])?.serverInfo?.permissions?.includes(
      "daemon.manage",
    ) === true;
  const extended = client as AgentImportClient | null;
  const current = useRef({ client: extended, cwd });
  current.current = { client: extended, cwd };
  const available =
    supported &&
    canManage &&
    !!projectId &&
    !!extended?.scanAgentSetup &&
    typeof extended.scanAgentSetup === "function";
  const ports = useMemo<AgentImportPorts>(() => {
    const repository = () => {
      const { client: sessionClient, cwd: path } = current.current;
      if (!sessionClient) throw new Error("PROJECT_BRIEF_HOST_UNAVAILABLE");
      return projectBriefRepository(sessionClient, path);
    };
    return {
      scan: (sources) => {
        const sessionClient = current.current.client;
        if (!sessionClient?.scanAgentSetup)
          return Promise.reject(new Error("AGENT_SETUP_UNSUPPORTED"));
        return sessionClient.scanAgentSetup(sources);
      },
      memory: {
        load: () => repository().load(),
        save: (brief, expected) => repository().save(brief, expected),
      },
      skill: {
        preview: (request: SetupImportRequest) => {
          const sessionClient = current.current.client;
          if (!sessionClient?.previewSetupImport)
            return Promise.reject(new Error("SETUP_IMPORT_UNSUPPORTED"));
          return sessionClient.previewSetupImport(request);
        },
        apply: (request: SetupImportRequest, revision: string, acknowledge?: boolean) => {
          const sessionClient = current.current.client;
          if (!sessionClient?.applySetupImport)
            return Promise.reject(new Error("SETUP_IMPORT_UNSUPPORTED"));
          return sessionClient.applySetupImport(request, revision, acknowledge);
        },
      },
    };
  }, []);
  if (!available || !projectId)
    return (
      <View style={styles.section}>
        <Text style={settingsStyles.rowTitle}>Import from another agent</Text>
        <Text style={settingsStyles.rowHint}>
          Connect to a computer with a newer Amble host and an active project to bring over memory
          and skills from Claude Code, Codex or Cursor.
        </Text>
      </View>
    );
  return (
    <AgentImportBody
      key={`${serverId}:${projectId}:${cwd}`}
      ports={ports}
      projectId={projectId}
      active={active}
    />
  );
}

function AgentImportBody({
  ports,
  projectId,
  active,
}: {
  ports: AgentImportPorts;
  projectId: string;
  active: boolean;
}) {
  const [model] = useState(() => openAgentImport(ports, projectId));
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const scan = useCallback(() => void model.scan(), [model]);
  const review = useCallback(() => void model.review(), [model]);
  const apply = useCallback(() => void model.importReviewed(), [model]);
  const disabled = state.busy || !active;
  const found = state.report?.sources.filter((source) => source.found) ?? [];
  return (
    <View style={styles.section} testID="agent-import">
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>
          Import from another agent
        </Text>
        <Text style={settingsStyles.rowHint}>
          Bring memory and text-only skills from {SOURCE_LABEL["claude-code"]}, {SOURCE_LABEL.codex}{" "}
          or {SOURCE_LABEL.cursor} into this project.
        </Text>
      </View>
      {state.error ? <Alert variant="error" size={size} description={state.error} /> : null}
      {state.phase === "idle" || state.phase === "scanning" ? (
        <View style={styles.card}>
          <Text style={settingsStyles.rowHint}>
            This scan reads text from known agent folders on this computer. It skips credential
            files and waits for your review before writing anything.
          </Text>
          <Button
            size={size}
            onPress={scan}
            disabled={disabled}
            loading={state.phase === "scanning"}
            style={styles.startAction}
            testID="agent-import-scan"
          >
            Look for memory and skills
          </Button>
        </View>
      ) : null}
      {state.phase === "select" && state.report ? (
        <SelectStep
          model={model}
          state={state}
          found={found}
          report={state.report}
          size={size}
          disabled={disabled}
          review={review}
        />
      ) : null}
      {state.phase === "reviewing" ? (
        <ImportProgress>Checking the project’s destinations…</ImportProgress>
      ) : null}
      {state.phase === "review" && state.plan ? (
        <ReviewStep model={model} state={state} size={size} disabled={disabled} apply={apply} />
      ) : null}
      {state.phase === "applying" ? (
        <ImportProgress>Writing the reviewed items…</ImportProgress>
      ) : null}
      {state.phase === "done" && state.result ? (
        <ResultStep state={state} size={size} scan={scan} />
      ) : null}
    </View>
  );
}

function SelectStep({
  model,
  state,
  report,
  found,
  size,
  disabled,
  review,
}: {
  model: AgentImportModel;
  state: AgentImportState;
  report: AgentSetupScanResult;
  found: AgentSetupScanResult["sources"];
  size: "sm" | "md";
  disabled: boolean;
  review: () => void;
}) {
  const [showSkipped, setShowSkipped] = useState(false);
  const entryCount = report.sources.reduce((total, source) => total + source.memory.length, 0);
  const skillCount = report.sources.reduce((total, source) => total + source.skills.length, 0);
  return (
    <>
      <Text accessibilityRole="header" style={styles.stepTitle}>
        Choose what to import
      </Text>
      <View style={styles.sources}>
        {report.sources.map((source) => (
          <View key={source.source} style={[styles.card, styles.sourceCard]}>
            <Text style={settingsStyles.rowTitle}>{SOURCE_LABEL[source.source]}</Text>
            <Text selectable style={styles.path}>
              {source.location}
            </Text>
            <Text style={settingsStyles.rowHint}>
              {source.found
                ? `${source.memory.length} memory · ${skillCountLabel(source.skills.length)}`
                : "Folder not found"}
            </Text>
          </View>
        ))}
      </View>
      {report.notices.map((notice) => (
        <Text key={notice} style={settingsStyles.rowHint}>
          {notice}
        </Text>
      ))}
      {report.sources.some((source) => source.skipped.length) ? (
        <>
          <Button size={size} variant="outline" onPress={() => setShowSkipped((value) => !value)}>
            {showSkipped ? "Hide what was left out" : "Show what was left out"}
          </Button>
          {showSkipped
            ? report.sources.flatMap((source) =>
                source.skipped.map((row) => (
                  <Text
                    key={`${source.source}-${row.kind}-${row.path}-${row.reason}`}
                    style={settingsStyles.rowHint}
                  >
                    {SOURCE_LABEL[source.source]} · {row.path}: {row.reason}
                  </Text>
                )),
              )
            : null}
        </>
      ) : null}
      {entryCount > 0 ? (
        <View style={styles.group}>
          <View style={styles.groupHeader}>
            <Text style={settingsStyles.rowTitle}>Memory entries</Text>
            <Button
              size={size}
              variant="ghost"
              onPress={model.selectAllEntries}
              disabled={disabled}
            >
              Select all
            </Button>
          </View>
          <Text style={settingsStyles.rowHint}>
            Each entry is saved as a convention in this project&apos;s Memory, with the source file
            named in its text.
          </Text>
          {report.sources.flatMap((source) =>
            source.memory.map((entry) => (
              <View
                key={entry.id}
                style={[
                  styles.card,
                  styles.item,
                  state.selectedEntries.includes(entry.id) && styles.selected,
                ]}
              >
                <View style={styles.itemText}>
                  <Text style={settingsStyles.rowTitle}>{entry.title}</Text>
                  <Text style={settingsStyles.rowHint}>
                    {SOURCE_LABEL[entry.source]} · {entry.origin.path}
                  </Text>
                </View>
                <Switch
                  value={state.selectedEntries.includes(entry.id)}
                  onValueChange={() => model.toggleEntry(entry.id)}
                  accessibilityLabel={`Import memory entry ${entry.title}`}
                  disabled={disabled}
                />
              </View>
            )),
          )}
        </View>
      ) : null}
      {skillCount > 0 ? (
        <View style={styles.group}>
          <Text style={settingsStyles.rowTitle}>Skills</Text>
          <Text style={settingsStyles.rowHint}>
            A skill installs into .agents/skills and .claude/skills in this project. Existing skills
            are never replaced.
          </Text>
          {report.sources.flatMap((source) =>
            source.skills.map((skill) => (
              <SkillSelectRow
                key={skill.id}
                skill={skill}
                selected={state.selectedSkills.includes(skill.id)}
                name={state.skillNames[skill.id] ?? skill.name}
                onToggle={() => model.toggleSkill(skill.id)}
                onName={(value) => model.renameSkill(skill.id, value)}
                disabled={disabled}
                size={size}
              />
            )),
          )}
        </View>
      ) : null}
      {entryCount === 0 && skillCount === 0 ? (
        <Alert
          size={size}
          title={found.length === 0 ? "No agent folders found" : "Nothing to import"}
          description={
            found.length === 0
              ? "This account has no Claude Code, Codex or Cursor folder on this computer."
              : "The folders contain no memory entries or valid text-only skills."
          }
        />
      ) : null}
      <View style={styles.footer}>
        <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
          {state.selectedEntries.length} memory · {skillCountLabel(state.selectedSkills.length)}{" "}
          selected
        </Text>
        <View style={styles.actions}>
          <Button size={size} variant="ghost" onPress={model.clearSelection} disabled={disabled}>
            Clear selection
          </Button>
          <Button
            size={size}
            onPress={review}
            disabled={
              disabled || (state.selectedEntries.length === 0 && state.selectedSkills.length === 0)
            }
            testID="agent-import-review"
          >
            Review import
          </Button>
        </View>
      </View>
    </>
  );
}

function SkillSelectRow({
  skill,
  selected,
  name,
  onToggle,
  onName,
  disabled,
  size,
}: {
  skill: AgentSetupSkill;
  selected: boolean;
  name: string;
  onToggle(): void;
  onName(value: string): void;
  disabled: boolean;
  size: "sm" | "md";
}) {
  return (
    <View style={[styles.card, selected && styles.selected]}>
      <View style={styles.item}>
        <View style={styles.itemText}>
          <Text style={settingsStyles.rowTitle}>{skill.name}</Text>
          <Text style={settingsStyles.rowHint}>
            {SOURCE_LABEL[skill.source]} · {skill.origin.path} · {skill.files.length} file
            {skill.files.length === 1 ? "" : "s"}
            {skill.omitted.length ? ` · ${skill.omitted.length} not installable` : ""}
          </Text>
          <Text style={settingsStyles.rowHint}>{skill.description}</Text>
          {skill.blockedReason ? (
            <Text style={settingsStyles.rowError}>{skill.blockedReason}</Text>
          ) : null}
          {skill.omitted.length && !skill.blockedReason ? (
            <Text style={settingsStyles.rowHint}>
              Left behind: {skill.omitted.slice(0, 4).join(", ")}
              {skill.omitted.length > 4 ? "…" : ""}
            </Text>
          ) : null}
        </View>
        <Switch
          value={selected}
          onValueChange={onToggle}
          accessibilityLabel={`Import skill ${skill.name}`}
          disabled={disabled || !!skill.blockedReason}
        />
      </View>
      {selected ? (
        <Field label="Import as">
          <FormTextInput
            size={size}
            initialValue={name}
            onChangeText={onName}
            editable={!disabled}
            accessibilityLabel={`Import name for ${skill.name}`}
            placeholder="lowercase-name"
          />
        </Field>
      ) : null}
    </View>
  );
}

function MemoryRow({ row }: { row: MemoryPlanRow }) {
  const status = {
    new: "Will be added",
    duplicate: "Already saved",
    "too-large": "Too large",
    overflow: "No free slot",
  }[row.status];
  return (
    <View style={styles.card}>
      <View style={styles.groupHeader}>
        <Text selectable style={[settingsStyles.rowTitle, styles.itemText]}>
          {row.entry.title}
        </Text>
        <ImportStatus tone={row.status === "new" ? "success" : "neutral"}>{status}</ImportStatus>
      </View>
      <Text selectable style={styles.path}>
        {row.entry.origin.path}
      </Text>
      <ScrollableCodeSurface
        accessibilityLabel={`Memory entry ${row.entry.title}`}
        maxHeight={160}
        horizontal={false}
        textStyle={styles.wrapped}
      >
        {row.text}
      </ScrollableCodeSurface>
    </View>
  );
}

function SkillReviewRow({ row }: { row: SkillPlanRow }) {
  return (
    <View style={styles.card}>
      <Text selectable style={settingsStyles.rowTitle}>
        {row.namespace}
      </Text>
      <Text selectable style={styles.path}>
        {row.preview ? row.preview.destination : row.request.source}
      </Text>
      {row.error ? <Text style={settingsStyles.rowError}>{row.error}</Text> : null}
      {row.preview?.scan?.requiresAcknowledgement ? (
        <View>
          <Text style={settingsStyles.rowHint}>
            The skill guard flagged this package. Review every file before importing.
          </Text>
          {row.preview.scan.findings.slice(0, 12).map((finding) => (
            <Text
              key={`${finding.kind}-${finding.path ?? "package"}-${finding.message}`}
              style={settingsStyles.rowHint}
            >
              {finding.path ? `${finding.path}: ` : ""}
              {finding.message}
            </Text>
          ))}
        </View>
      ) : null}
      {row.preview?.files.map((file) => (
        <View key={file.path} style={styles.previewFile}>
          <Text selectable style={settingsStyles.rowTitle}>
            {file.path}
          </Text>
          <Text style={settingsStyles.rowHint}>
            {file.status === "new"
              ? "New file"
              : file.status === "identical"
                ? "Already identical — skipped"
                : "Conflict — existing file will be preserved"}
          </Text>
          <ScrollableCodeSurface
            accessibilityLabel={`Proposed ${file.path}`}
            maxHeight={200}
            horizontal={false}
            textStyle={styles.wrapped}
          >
            {file.content}
          </ScrollableCodeSurface>
        </View>
      ))}
    </View>
  );
}

function ReviewStep({
  model,
  state,
  size,
  disabled,
  apply,
}: {
  model: AgentImportModel;
  state: AgentImportState;
  size: "sm" | "md";
  disabled: boolean;
  apply: () => void;
}) {
  const plan = state.plan!;
  const conflict = plan.skills.some((row) => row.error);
  const added = plan.memory.rows.filter((row) => row.status === "new").length;
  const duplicates = plan.memory.rows.filter((row) => row.status === "duplicate").length;
  const overflow = plan.memory.rows.filter((row) => row.status === "overflow").length;
  const tooLarge = plan.memory.rows.filter((row) => row.status === "too-large").length;
  const skillCount = plan.skills.length;
  return (
    <>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.stepTitle}>
          Review the import
        </Text>
        <Text style={settingsStyles.rowHint}>Destination: this project’s Memory and skills</Text>
        <Text style={settingsStyles.rowHint}>
          {added} memory {added === 1 ? "entry" : "entries"} will be added
          {duplicates ? `, ${duplicates} already saved` : ""}
          {overflow ? `, ${overflow} without a free slot` : ""}
          {tooLarge ? `, ${tooLarge} would make Memory too large` : ""}
          {skillCount ? `; ${skillCount} skill${skillCount === 1 ? "" : "s"} selected` : ""}.
        </Text>
      </View>
      {plan.memory.rows.length > 0 ? (
        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.stepTitle}>
            Memory entries
          </Text>
          {plan.memory.rows.map((row) => (
            <MemoryRow key={row.entry.id} row={row} />
          ))}
        </View>
      ) : null}
      {plan.skills.length > 0 ? (
        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.stepTitle}>
            Skills
          </Text>
          {plan.skills.map((row) => (
            <SkillReviewRow key={row.skill.id} row={row} />
          ))}
        </View>
      ) : null}
      {conflict ? (
        <Alert
          size={size}
          variant="warning"
          title="Resolve skill conflicts"
          description="Go back and rename or deselect the affected skills."
        />
      ) : null}
      <View style={[styles.card, styles.approval]}>
        <Switch
          value={state.reviewed}
          onValueChange={model.approve}
          accessibilityLabel="I reviewed every memory entry and skill file"
          disabled={disabled}
          testID="agent-import-approved"
        />
        <Text style={[settingsStyles.rowHint, styles.approvalLabel]}>
          I reviewed every memory entry, every proposed skill file and its source.
        </Text>
      </View>
      <View style={styles.actions}>
        <Button size={size} variant="outline" onPress={model.back} disabled={disabled}>
          Back
        </Button>
        <Button
          size={size}
          onPress={apply}
          disabled={disabled || !state.reviewed || conflict}
          testID="agent-import-apply"
        >
          Import reviewed items
        </Button>
      </View>
    </>
  );
}

function ResultStep({
  state,
  size,
  scan,
}: {
  state: AgentImportState;
  size: "sm" | "md";
  scan: () => void;
}) {
  const result = state.result!;
  return (
    <View accessibilityLiveRegion="polite" style={styles.card}>
      <Text accessibilityRole="header" style={styles.stepTitle}>
        {result.memory.status === "imported" ||
        result.skills.some((skill) => skill.status === "imported" || skill.status === "partial")
          ? "Import finished"
          : "Nothing was imported"}
      </Text>
      <Text style={settingsStyles.rowHint}>
        Memory:{" "}
        {result.memory.status === "imported"
          ? `${result.memory.added} added`
          : result.memory.status === "failed"
            ? "failed"
            : "nothing new"}
        {result.memory.duplicates ? ` · ${result.memory.duplicates} already saved` : ""}
        {result.memory.overflow ? ` · ${result.memory.overflow} without a free slot` : ""}
        {result.memory.tooLarge ? ` · ${result.memory.tooLarge} too large` : ""}
      </Text>
      {result.skills.map((skill) => (
        <View key={skill.namespace} style={styles.previewFile}>
          <View style={styles.groupHeader}>
            <Text style={[settingsStyles.rowTitle, styles.itemText]}>{skill.namespace}</Text>
            <ImportStatus tone={skill.status === "imported" ? "success" : "warning"}>
              {
                {
                  imported: "Imported",
                  partial: "Partially imported",
                  conflict: "Conflict",
                  failed: "Failed",
                }[skill.status]
              }
            </ImportStatus>
          </View>
          {skill.detail ? <Text style={settingsStyles.rowHint}>{skill.detail}</Text> : null}
        </View>
      ))}
      <Text style={settingsStyles.rowHint}>
        Imported skills are available to new conversations in this project. An open conversation is
        not changed. Memory is saved to this worktree&apos;s project brief.
      </Text>
      <Button size={size} variant="outline" onPress={scan} style={styles.startAction}>
        Look again
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3], paddingVertical: theme.spacing[4] },
  heading: { gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  stepTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  // The card keeps its surface so the name field inside it stays visible.
  selected: { borderColor: theme.colors.borderAccent },
  // Text waiting for approval wraps, so none of it sits off screen on a phone.
  wrapped: {
    ...(isWeb ? ({ whiteSpace: "pre-wrap", overflowWrap: "anywhere" } as object) : null),
  },
  sources: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  sourceCard: { flexBasis: 150, flexGrow: 1 },
  path: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.mono,
  },
  progress: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  startAction: { alignSelf: "flex-start" },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  approval: { flexDirection: "row", gap: theme.spacing[3], alignItems: "center" },
  approvalLabel: { flex: 1, minWidth: 0 },
  group: { gap: theme.spacing[2] },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  item: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  itemText: { flex: 1, minWidth: 0 },
  previewFile: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  status: {
    borderRadius: theme.borderRadius.base,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  neutral: { color: theme.colors.foregroundMuted, backgroundColor: theme.colors.surface2 },
  success: { color: theme.colors.statusSuccess, backgroundColor: theme.colors.statusSuccessTint },
  warning: { color: theme.colors.statusWarning, backgroundColor: theme.colors.statusWarningTint },
  danger: { color: theme.colors.statusDanger, backgroundColor: theme.colors.statusDangerTint },
}));
