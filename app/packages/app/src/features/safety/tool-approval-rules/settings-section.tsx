import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { SettingsInfoTip } from "@/components/settings/headings/settings-info-tip";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { settingsStyles } from "@/styles/settings";
import type {
  ToolApprovalRulesOperation,
  ToolApprovalRulesResult,
  ToolApprovalRulesSnapshot,
  ToolApprovalTestResult,
  ToolApprovalVerb,
} from "@getpaseo/protocol/tool-approval-rules";
import {
  approvalRulesStatus,
  canEditRules,
  failureKey,
  parseTestArgs,
  saveExpiredKey,
  sortRules,
} from "./model";

/** The slice of the daemon client this section uses, so it is testable without a socket. */
export interface ToolApprovalRulesClient {
  approvalRules: {
    run(operation: ToolApprovalRulesOperation): Promise<{ result: ToolApprovalRulesResult }>;
  };
}

const VERB_VARIANT: Record<ToolApprovalVerb, StatusBadgeVariant> = {
  allow: "success",
  ask: "warning",
  deny: "error",
};

/**
 * Settings > this computer > Permissions. Owner only, and gated on
 * `server_info.features.toolApprovalRules`; an older host shows nothing.
 */
export function ToolApprovalRulesSettingsSection({ serverId }: { serverId: string }) {
  const supported = useHostFeature(serverId, "toolApprovalRules");
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId) as ToolApprovalRulesClient | null;
  if (!supported || !isOwner || !client) return null;
  return <Connected key={serverId} client={client} />;
}

function codeOf(error: unknown): unknown {
  return (error as { code?: unknown } | null)?.code;
}

function Connected({ client }: { client: ToolApprovalRulesClient }) {
  const { t } = useTranslation();
  const [snapshot, setSnapshot] = useState<ToolApprovalRulesSnapshot | null>(null);
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState<{ key: string; error: boolean } | null>(null);
  const generation = useRef(0);
  const inFlight = useRef(true);

  const run = useCallback(
    async (operation: ToolApprovalRulesOperation): Promise<ToolApprovalRulesResult | null> => {
      if (inFlight.current) return null;
      const current = ++generation.current;
      inFlight.current = true;
      setPending(true);
      setMessage(null);
      try {
        const { result } = await client.approvalRules.run(operation);
        if (generation.current !== current) return null;
        return result;
      } catch (error) {
        if (generation.current !== current) return null;
        if (operation.op === "list") setFailed(true);
        else setMessage({ key: failureKey(codeOf(error)), error: true });
        return null;
      } finally {
        if (generation.current === current) {
          inFlight.current = false;
          setPending(false);
        }
      }
    },
    [client],
  );

  const load = useCallback(async () => {
    inFlight.current = false;
    setFailed(false);
    const result = await run({ op: "list" });
    if (result?.op === "list") setSnapshot(result.snapshot);
  }, [run]);

  useEffect(() => {
    void load();
    return () => {
      generation.current += 1;
    };
  }, [load]);

  const addRule = useCallback(
    async (rule: string, verb: ToolApprovalVerb): Promise<boolean> => {
      const result = await run({ op: "put", rule, verb });
      if (result?.op !== "put") return false;
      setSnapshot(result.snapshot);
      setMessage({ key: "toolApprovalRules.status.saved", error: false });
      return true;
    },
    [run],
  );

  const removeRule = useCallback(
    async (rule: string) => {
      const result = await run({ op: "remove", rule });
      if (result?.op === "remove") setSnapshot(result.snapshot);
    },
    [run],
  );

  const saveExpired = useCallback(
    async (agentId: string, expiredRequestId: string) => {
      const result = await run({ op: "save_expired", agentId, expiredRequestId });
      if (result?.op === "save_expired") {
        setSnapshot(result.snapshot);
        setMessage({ key: saveExpiredKey(result.status), error: result.status === "not_saved" });
      }
    },
    [run],
  );

  const runTest = useCallback(
    async (tool: string, args: Record<string, string>): Promise<ToolApprovalTestResult | null> => {
      const result = await run({ op: "test", tool, args });
      return result?.op === "test" ? result.result : null;
    },
    [run],
  );

  const fileState = snapshot?.fileState ?? null;
  const status = approvalRulesStatus(fileState, failed);
  const editable = canEditRules(fileState) && !pending;
  const rules = snapshot ? sortRules(snapshot.rules) : [];
  const statusIsError = status === "failed" || status === "unreadable";
  const statusText = status === "ready" ? null : t(`toolApprovalRules.status.${status}`);

  return (
    <SettingsSection title={t("toolApprovalRules.title")} heading={false}>
      <SettingsCard testID="approval-rules-settings">
        <HeaderRow
          statusText={statusText}
          statusIsError={statusIsError}
          failed={failed}
          pending={pending}
          onRetry={load}
        />
      </SettingsCard>
      {snapshot ? (
        <SnapshotRows
          snapshot={snapshot}
          rules={rules}
          fileState={fileState}
          editable={editable}
          pending={pending}
          onAdd={addRule}
          onRemove={removeRule}
          onSaveExpired={saveExpired}
          onRun={runTest}
        />
      ) : null}
      {message ? (
        <SettingsCard>
          <MessageRow text={t(message.key)} error={message.error} />
        </SettingsCard>
      ) : null}
    </SettingsSection>
  );
}

function HeaderRow({
  statusText,
  statusIsError,
  failed,
  pending,
  onRetry,
}: {
  statusText: string | null;
  statusIsError: boolean;
  failed: boolean;
  pending: boolean;
  onRetry: () => Promise<void>;
}): ReactNode {
  const { t } = useTranslation();
  // The long explanation lives in the info tip so the row stays one short line.
  const infoTip = useMemo(
    () => (
      <SettingsInfoTip
        title={t("toolApprovalRules.title")}
        info={`${t("toolApprovalRules.hint")}\n\n${t("toolApprovalRules.examples")}`}
        testID="approval-rules-info"
      />
    ),
    [t],
  );
  const hint = useMemo(
    () => (
      <View>
        <Text style={styles.hintLine}>{t("toolApprovalRules.short")}</Text>
        {statusText ? (
          <Text
            testID="approval-rules-status"
            style={statusIsError ? settingsStyles.rowError : styles.hintLine}
            accessibilityRole={statusIsError ? "alert" : "text"}
          >
            {statusText}
          </Text>
        ) : null}
      </View>
    ),
    [statusIsError, statusText, t],
  );
  return (
    <SettingsRow label={t("toolApprovalRules.title")} labelAccessory={infoTip} hint={hint}>
      {failed ? (
        <Button variant="outline" size="sm" onPress={() => void onRetry()} disabled={pending}>
          {t("toolApprovalRules.retry")}
        </Button>
      ) : null}
    </SettingsRow>
  );
}

function MessageRow({ text, error }: { text: string; error: boolean }): ReactNode {
  const hint = useMemo(
    () => (
      <Text
        testID="approval-rules-message"
        style={error ? settingsStyles.rowError : styles.hintLine}
        accessibilityRole={error ? "alert" : "text"}
      >
        {text}
      </Text>
    ),
    [error, text],
  );
  return <SettingsRow hint={hint} />;
}

function EmptyRow(): ReactNode {
  const { t } = useTranslation();
  const hint = useMemo(
    () => (
      <Text style={styles.hintLine} testID="approval-rules-empty">
        {t("toolApprovalRules.empty")}
      </Text>
    ),
    [t],
  );
  return <SettingsRow hint={hint} />;
}

function RuleRow({
  entry,
  editable,
  onRemove,
}: {
  entry: ToolApprovalRulesSnapshot["rules"][number];
  editable: boolean;
  onRemove: (rule: string) => Promise<void>;
}): ReactNode {
  const { t } = useTranslation();
  const hint = useMemo(
    () => (
      <Text selectable style={settingsStyles.diagnosticCode}>
        {entry.rule}
      </Text>
    ),
    [entry.rule],
  );
  return (
    <SettingsRow testID={`approval-rule-${entry.rule}`} hint={hint}>
      <View style={styles.trailing}>
        <StatusBadge
          label={t(`toolApprovalRules.verb.${entry.verb}`)}
          variant={VERB_VARIANT[entry.verb]}
        />
        <Button
          variant="ghost"
          size="sm"
          onPress={() => void onRemove(entry.rule)}
          disabled={!editable}
          accessibilityLabel={t("toolApprovalRules.remove", { rule: entry.rule })}
          testID={`approval-rule-remove-${entry.rule}`}
        >
          {t("toolApprovalRules.removeAction")}
        </Button>
      </View>
    </SettingsRow>
  );
}

function SnapshotRows({
  snapshot,
  rules,
  fileState,
  editable,
  pending,
  onAdd,
  onRemove,
  onSaveExpired,
  onRun,
}: {
  snapshot: ToolApprovalRulesSnapshot;
  rules: ToolApprovalRulesSnapshot["rules"];
  fileState: ToolApprovalRulesSnapshot["fileState"] | null;
  editable: boolean;
  pending: boolean;
  onAdd: (rule: string, verb: ToolApprovalVerb) => Promise<boolean>;
  onRemove: (rule: string) => Promise<void>;
  onSaveExpired: (agentId: string, expiredRequestId: string) => Promise<void>;
  onRun: (tool: string, args: Record<string, string>) => Promise<ToolApprovalTestResult | null>;
}): ReactNode {
  const { t } = useTranslation();
  return (
    <SettingsCard>
      {rules.length === 0 ? <EmptyRow /> : null}
      {rules.map((entry) => (
        <RuleRow key={entry.rule} entry={entry} editable={editable} onRemove={onRemove} />
      ))}
      <AddRuleRow canEdit={canEditRules(fileState)} disabled={!editable} onAdd={onAdd} />
      {snapshot.expired.length > 0 ? (
        <SettingsRow
          label={t("toolApprovalRules.expired.title")}
          hint={t("toolApprovalRules.expired.hint")}
        />
      ) : null}
      {snapshot.expired.map((item) => (
        <ExpiredRow
          key={`${item.agentId}:${item.requestId}`}
          invocation={item.invocation}
          proposal={item.proposal}
          disabled={!editable}
          onSave={() => void onSaveExpired(item.agentId, item.requestId)}
        />
      ))}
      <TryCallRow pending={pending} onRun={onRun} />
    </SettingsCard>
  );
}

function ExpiredRow({
  invocation,
  proposal,
  disabled,
  onSave,
}: {
  invocation: string;
  proposal: string;
  disabled: boolean;
  onSave: () => void;
}): ReactNode {
  const { t } = useTranslation();
  const hint = useMemo(
    () => (
      <View>
        <Text selectable style={settingsStyles.diagnosticCode}>
          {invocation}
        </Text>
        <Text style={styles.hintLine}>
          {t("toolApprovalRules.expired.proposal", { rule: proposal })}
        </Text>
      </View>
    ),
    [invocation, proposal, t],
  );
  return (
    <SettingsRow testID="approval-expired-row" hint={hint}>
      <Button variant="outline" size="sm" onPress={onSave} disabled={disabled}>
        {t("toolApprovalRules.expired.save")}
      </Button>
    </SettingsRow>
  );
}

function AddRuleRow({
  canEdit,
  disabled,
  onAdd,
}: {
  canEdit: boolean;
  disabled: boolean;
  onAdd: (rule: string, verb: ToolApprovalVerb) => Promise<boolean>;
}): ReactNode {
  const { t } = useTranslation();
  const [rule, setRule] = useState("");
  const [verb, setVerb] = useState<ToolApprovalVerb>("ask");
  const [formKey, setFormKey] = useState(0);
  const changeVerb = useCallback((value: string) => setVerb(value as ToolApprovalVerb), []);
  const add = useCallback(async () => {
    if (await onAdd(rule.trim(), verb)) {
      setRule("");
      setFormKey((value) => value + 1);
    }
  }, [onAdd, rule, verb]);
  const options = [
    {
      value: "allow",
      label: t("toolApprovalRules.verb.allow"),
      testID: "approval-rule-verb-allow",
    },
    { value: "ask", label: t("toolApprovalRules.verb.ask"), testID: "approval-rule-verb-ask" },
    { value: "deny", label: t("toolApprovalRules.verb.deny"), testID: "approval-rule-verb-deny" },
  ];
  return (
    <SettingsRow layout="stacked" controlLayout="fill">
      <View style={styles.stack}>
        <Field label={t("toolApprovalRules.add.label")} hint={t("toolApprovalRules.add.hint")}>
          <FormTextInput
            key={formKey}
            initialValue={rule}
            onChangeText={setRule}
            autoCapitalize="none"
            autoCorrect={false}
            editable={canEdit}
            placeholder={t("toolApprovalRules.add.placeholder")}
            accessibilityLabel={t("toolApprovalRules.add.label")}
            testID="approval-rule-input"
          />
        </Field>
        <SegmentedControl value={verb} onValueChange={changeVerb} options={options} />
        <Button
          variant="outline"
          size="sm"
          onPress={() => void add()}
          disabled={disabled || rule.trim() === ""}
          testID="approval-rule-add"
        >
          {t("toolApprovalRules.add.action")}
        </Button>
      </View>
    </SettingsRow>
  );
}

function TryCallRow({
  pending,
  onRun,
}: {
  pending: boolean;
  onRun: (tool: string, args: Record<string, string>) => Promise<ToolApprovalTestResult | null>;
}): ReactNode {
  const { t } = useTranslation();
  const [tool, setTool] = useState("");
  const [argsText, setArgsText] = useState("");
  const [result, setResult] = useState<ToolApprovalTestResult | null>(null);
  const [invalid, setInvalid] = useState(false);
  const check = useCallback(async () => {
    const args = parseTestArgs(argsText);
    setInvalid(args === null);
    if (args === null) return;
    setResult(await onRun(tool.trim(), args));
  }, [argsText, onRun, tool]);
  return (
    <SettingsRow
      label={t("toolApprovalRules.test.title")}
      hint={t("toolApprovalRules.test.hint")}
      layout="stacked"
      controlLayout="fill"
    >
      <View style={styles.stack}>
        <Field label={t("toolApprovalRules.test.tool")}>
          <FormTextInput
            initialValue={tool}
            onChangeText={setTool}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={t("toolApprovalRules.test.tool")}
            testID="approval-test-tool"
          />
        </Field>
        <Field
          label={t("toolApprovalRules.test.args")}
          hint={t("toolApprovalRules.test.argsHint")}
          error={invalid ? t("toolApprovalRules.test.argsInvalid") : null}
        >
          <FormTextInput
            initialValue={argsText}
            onChangeText={setArgsText}
            multiline
            numberOfLines={3}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={t("toolApprovalRules.test.args")}
            testID="approval-test-args"
          />
        </Field>
        <Button
          variant="outline"
          size="sm"
          onPress={() => void check()}
          disabled={pending || tool.trim() === ""}
          testID="approval-test-run"
        >
          {t("toolApprovalRules.test.action")}
        </Button>
        {result ? (
          <View testID="approval-test-result">
            <Text style={styles.hintLine}>
              {t(`toolApprovalRules.test.verdict.${result.verdict}`)}
            </Text>
            {result.decidingRules.length > 0 ? (
              <Text selectable style={settingsStyles.diagnosticCode}>
                {result.decidingRules.join(", ")}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  stack: {
    gap: theme.spacing[2],
  },
  hintLine: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
