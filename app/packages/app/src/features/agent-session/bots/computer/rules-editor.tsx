import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { settingsStyles } from "@/styles/settings";
import { styles } from "../styles";
import { PaneInset } from "../settings/pane-fields";
import { RULES_NOT_SET_UP, RULES_UNSUPPORTED } from "./rules-port";
import {
  RULE_KINDS,
  RULE_LIMIT,
  RULE_PATTERN_ERROR_COPY,
  addRule,
  describeRules,
  draftFromPolicy,
  forgetRulesDraft,
  moveRule,
  policyInputFromDraft,
  recallRulesDraft,
  rememberRulesDraft,
  removeRule,
  sameDraft,
  toggleRuleKind,
  updateRule,
  validateRules,
  checkAddress,
  ENFORCED_CHECK_KINDS,
  type BotComputerRulesPort,
  type RulesCheckResult,
  type RuleDraft,
  type RuleKind,
  type RulePatternError,
  type RulesDraft,
  type StandingEntry,
} from "./rules-model";
import { ComputerWhatIf } from "./what-if";

interface Props {
  dotId: string;
  /** Null when the bot's computer has no rules store; the editor then renders nothing. */
  port: BotComputerRulesPort | null;
  /** Retained panels pass false while hidden; nothing is loaded then. */
  active: boolean;
}

type Notice = {
  kind: "saved" | "approval" | "conflict" | "error";
  text: string;
  code?: string;
} | null;
/** The host's or transport's own diagnostic code; never a guess at the cause. */
const codeOf = (error: unknown) =>
  error instanceof Error && /^BOT_[A-Z_]+$/.test(error.message)
    ? error.message
    : "BOT_COMPUTER_UNAVAILABLE";
const NOTICE_COPY = {
  saved: "Computer rules saved.",
  approval: "Loosening waits for your approval in Bots settings. Edits are kept.",
  conflict: "Changed elsewhere. Reload, then re-apply your kept edits.",
  error: "Not saved. Edits are kept. {{code}}",
} as const;

/**
 * "Computer rules": which sites this bot's browser may open, and whether the owner previews
 * each action first. The host enforces every rule; this editor only edits and explains them.
 * Unsaved edits are kept per bot, so closing the panel or a failed save never loses them.
 */
export function BotComputerRules({ dotId, port, active }: Props) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<RulesDraft | null>(null);
  const [draft, setDraft] = useState<RulesDraft | null>(null);
  const draftRef = useRef<RulesDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [unsupported, setUnsupported] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const generation = useRef(0);

  useEffect(() => {
    if (!port || !active) return;
    const mine = ++generation.current;
    setLoadError(null);
    setUnsupported(false);
    port
      .load()
      .then((policy) => {
        if (generation.current !== mine) return undefined;
        const base = draftFromPolicy(policy);
        const start = recallRulesDraft(dotId) ?? base;
        draftRef.current = start;
        setSaved(base);
        setDraft(start);
        return undefined;
      })
      .catch((error: unknown) => {
        if (generation.current !== mine) return;
        // An older host that does not know the rules requests: say so, rather than "could not load".
        if (error instanceof Error && error.message === RULES_UNSUPPORTED) setUnsupported(true);
        else setLoadError(codeOf(error));
      });
    return () => {
      generation.current += 1;
    };
  }, [port, active, dotId, attempt]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const edit = useCallback(
    (change: (current: RulesDraft) => RulesDraft) => {
      const current = draftRef.current;
      if (!current) return;
      const next = change(current);
      draftRef.current = next;
      setDraft(next);
      setNotice(null);
      rememberRulesDraft(dotId, next);
    },
    [dotId],
  );
  const setDefault = useCallback(
    (value: string) =>
      edit((current) => ({ ...current, defaultEffect: value as "allow" | "deny" })),
    [edit],
  );
  const togglePreview = useCallback(
    () => edit((current) => ({ ...current, preview: !current.preview })),
    [edit],
  );
  const patchRule = useCallback(
    (key: string, patch: Partial<Omit<RuleDraft, "key">>) =>
      edit((current) => updateRule(current, key, patch)),
    [edit],
  );
  const toggleKind = useCallback(
    (key: string, kind: RuleKind) => edit((current) => toggleRuleKind(current, key, kind)),
    [edit],
  );
  const move = useCallback(
    (key: string, direction: -1 | 1) => edit((current) => moveRule(current, key, direction)),
    [edit],
  );
  const remove = useCallback((key: string) => edit((current) => removeRule(current, key)), [edit]);
  const add = useCallback(() => edit((current) => addRule(current, "deny")), [edit]);

  const effects = useMemo(
    () => [
      { value: "allow", label: t("botsActions.allow"), testID: "rules-unmatched-allow" },
      { value: "deny", label: t("Block"), testID: "rules-unmatched-deny" },
    ],
    [t],
  );
  const validation = useMemo(() => (draft ? validateRules(draft) : null), [draft]);
  const dirty = !!draft && !!saved && !sameDraft(draft, saved);

  const save = useCallback(async () => {
    if (!port || !draft || !validation?.valid || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await port.save(policyInputFromDraft(draft), draft.baseRevision);
      if (result.status === "saved") {
        const base = draftFromPolicy(result.policy);
        draftRef.current = base;
        setSaved(base);
        setDraft(base);
        forgetRulesDraft(dotId);
        setNotice({ kind: "saved", text: NOTICE_COPY.saved });
      } else if (result.status === "awaiting_owner_approval") {
        // Loosening needs the owner's approval; the draft stays until it is decided.
        setNotice({ kind: "approval", text: NOTICE_COPY.approval });
      } else {
        setNotice({ kind: "conflict", text: NOTICE_COPY.conflict });
      }
    } catch (error) {
      setNotice({ kind: "error", text: NOTICE_COPY.error, code: codeOf(error) });
    } finally {
      setBusy(false);
    }
  }, [port, draft, validation, busy, dotId]);

  const discard = useCallback(() => {
    if (!saved) return;
    forgetRulesDraft(dotId);
    draftRef.current = saved;
    setDraft(saved);
    setNotice(null);
  }, [saved, dotId]);

  if (!port) return null;
  if (unsupported)
    return (
      <View style={styles.section} accessibilityLabel={t("Computer rules")}>
        <Text accessibilityRole="header" style={settingsStyles.sectionHeaderTitle}>
          {t("Computer rules")}
        </Text>
        <Text style={styles.muted} testID="rules-unsupported">
          {t("botsStanding.rulesCheck.unavailable")}
        </Text>
      </View>
    );
  return (
    <View style={styles.section} accessibilityLabel={t("Computer rules")}>
      <Text accessibilityRole="header" style={settingsStyles.sectionHeaderTitle}>
        {t("Computer rules")}
      </Text>
      <Text style={styles.muted}>{t("botsStanding.rulesCheck.covers")}</Text>
      {loadError && (
        <>
          <Text accessibilityRole="alert" style={styles.error}>
            {loadError === RULES_NOT_SET_UP
              ? t("botsStanding.rulesCheck.notSetUp", { code: loadError })
              : t("Computer rules could not be loaded. {{code}}", { code: loadError })}
          </Text>
          <View style={styles.row}>
            <Button variant="outline" onPress={retry}>
              {t("botsActions.tryAgain")}
            </Button>
          </View>
        </>
      )}
      {draft && validation && (
        <>
          {draft.rules.length > 0 && <Text style={styles.muted}>{t(describeRules(draft))}</Text>}
          <SettingsCard>
            <SettingsRow label={t("Unmatched sites")}>
              <SegmentedControl
                options={effects}
                value={draft.defaultEffect}
                onValueChange={setDefault}
                testID="rules-unmatched"
              />
            </SettingsRow>
            <SettingsRow label={t("Ask me before each action")}>
              <Switch
                accessibilityLabel={t("Ask me before each action")}
                value={draft.preview}
                onValueChange={togglePreview}
              />
            </SettingsRow>
          </SettingsCard>
          {draft.preview && (
            <Text style={styles.muted}>
              {t("Opening, clicking and typing wait for your OK. Typed text is never shown.")}
            </Text>
          )}
          {draft.rules.map((rule, index) => (
            <RuleRow
              key={rule.key}
              rule={rule}
              index={index}
              total={draft.rules.length}
              error={validation.errors[rule.key] ?? null}
              noKinds={validation.noKinds.includes(rule.key)}
              busy={busy}
              onPatch={patchRule}
              onToggleKind={toggleKind}
              onMove={move}
              onRemove={remove}
            />
          ))}
          <View style={styles.row}>
            <Button
              variant="outline"
              disabled={busy || draft.rules.length >= RULE_LIMIT}
              onPress={add}
            >
              {t("Add a rule")}
            </Button>
            {dirty && (
              <>
                <Button variant="default" disabled={busy || !validation.valid} onPress={save}>
                  {busy ? t("Saving...") : t("Save rules")}
                </Button>
                <Button variant="ghost" disabled={busy} onPress={discard}>
                  {t("Discard changes")}
                </Button>
              </>
            )}
          </View>
          <SettingsCard>
            <SettingsDisclosureRow title={t("botsStanding.rulesCheck.title")}>
              <View style={styles.section}>
                <RulesCheck
                  port={port}
                  draft={draft}
                  saved={saved}
                  dirty={dirty}
                  valid={validation.valid}
                  busy={busy}
                />
                <ComputerWhatIf
                  port={port}
                  draft={dirty && validation.valid ? policyInputFromDraft(draft) : undefined}
                  blocked={dirty && !validation.valid}
                  busy={busy}
                />
              </View>
            </SettingsDisclosureRow>
          </SettingsCard>
          <StandingAnswers port={port} active={active} />
          {validation.tooMany && (
            <Text accessibilityRole="alert" style={styles.error}>
              {t("There are too many rules.")}
            </Text>
          )}
          {!!notice && (
            <Text
              accessibilityRole={notice.kind === "saved" ? undefined : "alert"}
              accessibilityLiveRegion="polite"
              style={
                notice.kind === "error" || notice.kind === "conflict" ? styles.error : styles.muted
              }
            >
              {t(notice.text, { code: notice.code })}
            </Text>
          )}
        </>
      )}
    </View>
  );
}

/**
 * The Owner's "Always allow here" answers (ADR-0160): every one is listed with Turn off, and a
 * hidden answer is never drawn. Absent on a host that does not keep them.
 */
function StandingRow({
  entry,
  busy,
  onTurnOff,
}: {
  entry: StandingEntry;
  busy: boolean;
  onTurnOff(id: string): void;
}) {
  const { t } = useTranslation();
  const off = useCallback(() => onTurnOff(entry.id), [entry.id, onTurnOff]);
  return (
    <View style={styles.row} testID={`computer-standing-${entry.id}`}>
      <Text style={styles.muted}>
        {entry.kind}: {entry.verb} on {entry.host || t("this computer")}
      </Text>
      <Button
        variant="outline"
        disabled={busy}
        onPress={off}
        testID={`computer-standing-off-${entry.id}`}
      >
        {busy ? t("botsActions.turningOff") : t("botsActions.turnOff")}
      </Button>
    </View>
  );
}

function StandingAnswers({ port, active }: { port: BotComputerRulesPort; active: boolean }) {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<StandingEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active || !port.standing) return;
    let cancelled = false;
    const load = async () => {
      try {
        const next = await port.standing!();
        if (!cancelled) {
          setEntries(next);
          setError(null);
        }
      } catch (caught) {
        if (!cancelled) {
          setEntries([]);
          setError(codeOf(caught));
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [port, active, attempt]);

  const turnOff = useCallback(
    (id: string) => {
      if (!port.revokeStanding) return;
      setBusy(id);
      void (async () => {
        try {
          setEntries(await port.revokeStanding!(id));
          setError(null);
        } catch (caught) {
          setError(codeOf(caught));
        } finally {
          setBusy(null);
        }
      })();
    },
    [port],
  );
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const failed = error !== null;

  if (!port.standing || entries === null || (!entries.length && !failed)) return null;

  return (
    <View style={styles.section} accessibilityLabel={t("botsActions.allowedWithoutAsking")}>
      <Text accessibilityRole="header" style={settingsStyles.sectionHeaderTitle}>
        {t("botsActions.allowedWithoutAsking")}
      </Text>
      <Text style={styles.muted}>{t("Turn one off and it asks again.")}</Text>
      {entries.map((entry) => (
        <StandingRow key={entry.id} entry={entry} busy={busy !== null} onTurnOff={turnOff} />
      ))}
      {failed && (
        <>
          <Text accessibilityRole="alert" style={styles.error}>
            {t("Saved answers could not be read. {{code}}", { code: error })}
          </Text>
          <View style={styles.row}>
            <Button variant="outline" onPress={retry}>
              {t("botsActions.tryAgain")}
            </Button>
          </View>
        </>
      )}
    </View>
  );
}

interface RuleRowProps {
  rule: RuleDraft;
  index: number;
  total: number;
  error: RulePatternError | null;
  noKinds: boolean;
  busy: boolean;
  onPatch(key: string, patch: Partial<Omit<RuleDraft, "key">>): void;
  onToggleKind(key: string, kind: RuleKind): void;
  onMove(key: string, direction: -1 | 1): void;
  onRemove(key: string): void;
}

function RuleRow({
  rule,
  index,
  total,
  error,
  noKinds,
  busy,
  onPatch,
  onToggleKind,
  onMove,
  onRemove,
}: RuleRowProps) {
  const { t } = useTranslation();
  const setEffect = useCallback(
    (value: string) => onPatch(rule.key, { effect: value as "allow" | "deny" }),
    [onPatch, rule.key],
  );
  const toggleKind = useCallback(
    (value: string) => onToggleKind(rule.key, value as RuleKind),
    [onToggleKind, rule.key],
  );
  const setPattern = useCallback(
    (value: string) => onPatch(rule.key, { pattern: value }),
    [onPatch, rule.key],
  );
  const up = useCallback(() => onMove(rule.key, -1), [onMove, rule.key]);
  const down = useCallback(() => onMove(rule.key, 1), [onMove, rule.key]);
  const drop = useCallback(() => onRemove(rule.key), [onRemove, rule.key]);
  const n = index + 1;
  return (
    <View accessibilityLabel={t("Rule {{n}} of {{total}}", { n, total })}>
      <SettingsCard>
        <PaneInset>
          <View style={styles.row}>
            <Toggle
              id="deny"
              label={t("Block")}
              selected={rule.effect === "deny"}
              onSelect={setEffect}
            />
            <Toggle
              id="allow"
              label={t("botsActions.allow")}
              selected={rule.effect === "allow"}
              onSelect={setEffect}
            />
            {RULE_KINDS.map((kind) => (
              <Toggle
                key={kind.id}
                id={kind.id}
                label={t(kind.label)}
                selected={rule.kinds.includes(kind.id)}
                onSelect={toggleKind}
              />
            ))}
          </View>
          <Field
            label={t("Site")}
            hint={t("e.g. *.example.com/admin/*")}
            error={error ? t(RULE_PATTERN_ERROR_COPY[error]) : null}
          >
            <FormTextInput
              accessibilityLabel={t("Site for rule {{n}}", { n })}
              initialValue={rule.pattern}
              onChangeText={setPattern}
              maxLength={300}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
            />
          </Field>
          {noKinds && (
            <Text accessibilityRole="alert" style={styles.error}>
              {t("Choose at least one action for this rule.")}
            </Text>
          )}
          <View style={styles.row}>
            <Button
              variant="ghost"
              disabled={busy || index === 0}
              accessibilityLabel={t("Move rule {{n}} up", { n })}
              onPress={up}
            >
              {t("Move up")}
            </Button>
            <Button
              variant="ghost"
              disabled={busy || index === total - 1}
              accessibilityLabel={t("Move rule {{n}} down", { n })}
              onPress={down}
            >
              {t("Move down")}
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              accessibilityLabel={t("Remove rule {{n}}", { n })}
              onPress={drop}
            >
              {t("Remove")}
            </Button>
          </View>
        </PaneInset>
      </SettingsCard>
    </View>
  );
}

function Toggle({
  id,
  label,
  selected,
  onSelect,
}: {
  id: string;
  label: string;
  selected: boolean;
  onSelect(id: string): void;
}) {
  const press = useCallback(() => onSelect(id), [onSelect, id]);
  const state = useMemo(() => ({ checked: selected }), [selected]);
  return (
    <Button
      variant={selected ? "default" : "outline"}
      accessibilityRole="checkbox"
      accessibilityState={state}
      accessibilityLabel={label}
      onPress={press}
    >
      {label}
    </Button>
  );
}

type CheckState =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "failed"; code: string }
  | {
      phase: "done";
      stamp: string;
      result: RulesCheckResult;
      usedDraft: boolean;
      patterns: string[];
      preview: boolean;
      kind: RuleKind;
    };

/**
 * "Try a site": what the host's own evaluator says about one page, against the saved rules or the
 * Owner's valid unsaved edits. Nothing is opened. Only the answer the single engine can give: allowed
 * or blocked, and which rule (or the setting for unmatched sites) decided.
 */
function RulesCheck({
  port,
  draft,
  saved,
  dirty,
  valid,
  busy,
}: {
  port: BotComputerRulesPort;
  draft: RulesDraft;
  saved: RulesDraft | null;
  dirty: boolean;
  valid: boolean;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const [address, setAddress] = useState("");
  const [kind, setKind] = useState<RuleKind>("navigate");
  const [state, setState] = useState<CheckState>({ phase: "idle" });
  const blocked = dirty && !valid;
  const usesDraft = dirty && valid;
  const stamp = JSON.stringify(policyInputFromDraft(usesDraft ? draft : (saved ?? draft)));
  const typed = checkAddress(address);
  const run = useCallback(async () => {
    if (!typed || blocked) return;
    const used = usesDraft ? draft : (saved ?? draft);
    setState({ phase: "checking" });
    try {
      const result = await port.check({
        kind,
        url: typed,
        ...(usesDraft ? { policy: policyInputFromDraft(draft) } : {}),
      });
      setState({
        phase: "done",
        stamp,
        result,
        usedDraft: usesDraft,
        patterns: used.rules.map((rule) => rule.pattern.trim()),
        preview: used.preview,
        kind,
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setState({
        phase: "failed",
        code: /^BOT_[A-Z_]+$/.test(code) ? code : "BOT_COMPUTER_UNAVAILABLE",
      });
    }
  }, [typed, blocked, usesDraft, draft, saved, port, kind, stamp]);
  const pickKind = useCallback((value: string) => setKind(value as RuleKind), []);
  const shown =
    state.phase === "done" && state.stamp === stamp && state.kind === kind ? state : null;
  return (
    <View style={styles.section} accessibilityLabel={t("botsStanding.rulesCheck.title")}>
      <Text style={styles.muted}>{t("botsStanding.rulesCheck.hint")}</Text>
      <Field label={t("botsStanding.rulesCheck.address")}>
        <FormTextInput
          accessibilityLabel={t("botsStanding.rulesCheck.address")}
          placeholder="https://example.com/page"
          onChangeText={setAddress}
          maxLength={2048}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
        />
      </Field>
      <View style={styles.row} accessibilityLabel={t("botsStanding.rulesCheck.kindLabel")}>
        {(["navigate", "interact"] as const).map((id) => (
          <Toggle
            key={id}
            id={id}
            label={t(`botsStanding.rulesCheck.kind.${id}`)}
            selected={kind === id}
            onSelect={pickKind}
          />
        ))}
      </View>
      <Text style={styles.muted} testID="rules-check-source">
        {blocked
          ? t("botsStanding.rulesCheck.fixRules")
          : usesDraft
            ? t("botsStanding.rulesCheck.usingDraft")
            : t("botsStanding.rulesCheck.usingSaved")}
      </Text>
      <View style={styles.row}>
        <Button
          variant="outline"
          disabled={busy || blocked || !typed || state.phase === "checking"}
          testID="rules-check-run"
          onPress={run}
        >
          {state.phase === "checking"
            ? t("botsStanding.rulesCheck.checking")
            : t("botsStanding.rulesCheck.run")}
        </Button>
      </View>
      {state.phase === "failed" && (
        <Text accessibilityRole="alert" style={styles.error} testID="rules-check-failed">
          {t("botsStanding.rulesCheck.failed", { code: state.code })}
        </Text>
      )}
      {shown && (
        <View accessibilityLiveRegion="polite" style={styles.section} testID="rules-check-result">
          <Text
            style={shown.result.effect === "allow" ? styles.title : styles.error}
            testID="rules-check-verdict"
          >
            {shown.result.effect === "allow"
              ? t("botsStanding.rulesCheck.allowed")
              : t("botsStanding.rulesCheck.blocked")}
          </Text>
          <Text style={styles.muted} testID="rules-check-why">
            {shown.result.reason === "rule" && shown.result.ruleIndex !== null
              ? t("botsStanding.rulesCheck.byRule", {
                  n: shown.result.ruleIndex + 1,
                  pattern: shown.patterns[shown.result.ruleIndex] ?? "",
                })
              : shown.result.reason === "unparseable_url"
                ? t("botsStanding.rulesCheck.notAddress")
                : t("botsStanding.rulesCheck.byDefault")}
          </Text>
          {shown.result.effect === "allow" &&
            shown.preview &&
            ENFORCED_CHECK_KINDS.includes(shown.kind) && (
              <Text style={styles.muted}>{t("botsStanding.rulesCheck.previewNote")}</Text>
            )}
        </View>
      )}
    </View>
  );
}
