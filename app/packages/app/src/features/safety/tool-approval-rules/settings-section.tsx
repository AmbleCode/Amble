import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { SettingsSection } from "@/components/settings/headings/settings-section";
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
    <SettingsSection title={t("toolApprovalRules.title")}>
      <View style={settingsStyles.card} testID="approval-rules-settings">
        <View style={settingsStyles.row}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>{t("toolApprovalRules.title")}</Text>
            <Text style={settingsStyles.rowHint}>{t("toolApprovalRules.hint")}</Text>
            <Text style={settingsStyles.rowHint}>{t("toolApprovalRules.examples")}</Text>
            {statusText ? (
              <Text
                testID="approval-rules-status"
                style={statusIsError ? settingsStyles.rowError : settingsStyles.rowHint}
                accessibilityRole={statusIsError ? "alert" : "text"}
              >
                {statusText}
              </Text>
            ) : null}
          </View>
          {failed ? (
            <Button variant="outline" size="sm" onPress={() => void load()} disabled={pending}>
              {t("toolApprovalRules.retry")}
            </Button>
          ) : null}
        </View>

        {snapshot ? (
          <>
            {rules.length === 0 ? (
              <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
                <Text style={settingsStyles.rowHint} testID="approval-rules-empty">
                  {t("toolApprovalRules.empty")}
                </Text>
              </View>
            ) : (
              rules.map((entry) => (
                <View
                  key={entry.rule}
                  style={[settingsStyles.row, settingsStyles.rowBorder]}
                  testID={`approval-rule-${entry.rule}`}
                >
                  <View style={settingsStyles.rowContent}>
                    <Text selectable style={settingsStyles.diagnosticCode}>
                      {entry.rule}
                    </Text>
                  </View>
                  <StatusBadge
                    label={t(`toolApprovalRules.verb.${entry.verb}`)}
                    variant={VERB_VARIANT[entry.verb]}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    onPress={() => void removeRule(entry.rule)}
                    disabled={!editable}
                    accessibilityLabel={t("toolApprovalRules.remove", { rule: entry.rule })}
                    testID={`approval-rule-remove-${entry.rule}`}
                  >
                    {t("toolApprovalRules.removeAction")}
                  </Button>
                </View>
              ))
            )}

            <AddRuleRow canEdit={canEditRules(fileState)} disabled={!editable} onAdd={addRule} />

            {snapshot.expired.length > 0 ? (
              <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
                <View style={settingsStyles.rowContent}>
                  <Text style={settingsStyles.rowTitle}>
                    {t("toolApprovalRules.expired.title")}
                  </Text>
                  <Text style={settingsStyles.rowHint}>{t("toolApprovalRules.expired.hint")}</Text>
                  {snapshot.expired.map((item) => (
                    <ExpiredRow
                      key={`${item.agentId}:${item.requestId}`}
                      invocation={item.invocation}
                      proposal={item.proposal}
                      disabled={!editable}
                      onSave={() => void saveExpired(item.agentId, item.requestId)}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            <TryCallRow pending={pending} onRun={runTest} />
          </>
        ) : null}

        {message ? (
          <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
            <Text
              testID="approval-rules-message"
              style={message.error ? settingsStyles.rowError : settingsStyles.rowHint}
              accessibilityRole={message.error ? "alert" : "text"}
            >
              {t(message.key)}
            </Text>
          </View>
        ) : null}
      </View>
    </SettingsSection>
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
  return (
    <View style={settingsStyles.row} testID="approval-expired-row">
      <View style={settingsStyles.rowContent}>
        <Text selectable style={settingsStyles.diagnosticCode}>
          {invocation}
        </Text>
        <Text style={settingsStyles.rowHint}>
          {t("toolApprovalRules.expired.proposal", { rule: proposal })}
        </Text>
      </View>
      <Button variant="outline" size="sm" onPress={onSave} disabled={disabled}>
        {t("toolApprovalRules.expired.save")}
      </Button>
    </View>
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
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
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
    </View>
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
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("toolApprovalRules.test.title")}</Text>
        <Text style={settingsStyles.rowHint}>{t("toolApprovalRules.test.hint")}</Text>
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
            <Text style={settingsStyles.rowHint}>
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
    </View>
  );
}
