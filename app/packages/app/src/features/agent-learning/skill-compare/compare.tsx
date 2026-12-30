// Try a skill change before approving it: pick past requests, see the cost, run both versions with
// no tools, choose the better one, then learn which was which. Nothing runs until Run is pressed.
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  SKILL_COMPARE_MAX_TASKS,
  SKILL_COMPARE_TASK_MAX,
  type BotSkillCompareRequest,
  type BotSkillCompareResult,
} from "@getpaseo/protocol/bot-skill-compare";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { PressHighlight } from "@/components/ui/press-highlight";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useCorrectionsText } from "@/features/agent-session/bots/knowledge/corrections-strings";

export interface SkillCompareSubject {
  agentId: string;
  /** The version in use now; null when the skill is new. */
  before: string | null;
  after: string;
}

export interface SkillComparePort {
  request(request: BotSkillCompareRequest): Promise<BotSkillCompareResult>;
}

type Side = "a" | "b";
interface Pair {
  task: string;
  a: string;
  b: string;
}
type Estimate = Extract<BotSkillCompareResult, { type: "estimate" }>;
type Stage =
  | { name: "closed" }
  | { name: "loading" }
  | { name: "choose"; subject: SkillCompareSubject; tasks: string[] }
  | { name: "running"; done: number; total: number }
  | {
      name: "done";
      subject: SkillCompareSubject;
      pairs: Pair[];
      newSide: Side;
      tokens: number | null;
      pick: Side | "same" | null;
    };

export function SkillCompare({
  load,
  port,
  random = Math.random,
}: {
  /** The two texts to compare; asked for when the person opens the comparison. */
  load(): Promise<SkillCompareSubject>;
  port: SkillComparePort;
  random?(): number;
}) {
  const c = useCorrectionsText();
  const [stage, setStage] = useState<Stage>({ name: "closed" });
  const [error, setError] = useState<string | null>(null);
  // Closing or stopping bumps this, and a late reply from before it is dropped.
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  const fail = useCallback(
    (failure: unknown) => {
      const code = failure instanceof Error ? /BOT_[A-Z_]+/u.exec(failure.message)?.[0] : undefined;
      setError(
        code === "BOT_SKILL_COMPARE_MODEL"
          ? c("compareModel")
          : c("compareFailed", { code: code ?? "BOT_SKILL_COMPARE_UNAVAILABLE" }),
      );
      setStage({ name: "closed" });
    },
    [c],
  );

  const open = useCallback(async () => {
    const mine = ++run.current;
    setError(null);
    setStage({ name: "loading" });
    try {
      const subject = await load();
      const result = await port.request({ action: "tasks", agentId: subject.agentId });
      if (mine !== run.current || result.type !== "tasks") return;
      setStage({ name: "choose", subject, tasks: result.tasks.map((task) => task.text) });
    } catch (failure) {
      if (mine === run.current) fail(failure);
    }
  }, [load, port, fail]);

  const close = useCallback(() => {
    run.current += 1;
    setStage({ name: "closed" });
  }, []);

  const start = useCallback(
    async (subject: SkillCompareSubject, tasks: string[]) => {
      const mine = ++run.current;
      const total = tasks.length * 2;
      const newSide: Side = random() < 0.5 ? "a" : "b";
      const pairs: Pair[] = [];
      let tokens: number | null = 0;
      let done = 0;
      setStage({ name: "running", done, total });
      try {
        for (const task of tasks) {
          const pair: Pair = { task, a: "", b: "" };
          for (const side of ["a", "b"] as const) {
            const result = await port.request({
              action: "answer",
              agentId: subject.agentId,
              skill: side === newSide ? subject.after : subject.before,
              task,
            });
            if (mine !== run.current || result.type !== "answer") return;
            pair[side] = result.text;
            tokens =
              tokens === null || result.outputTokens === undefined
                ? null
                : tokens + (result.inputTokens ?? 0) + result.outputTokens;
            done += 1;
            setStage({ name: "running", done, total });
          }
          pairs.push(pair);
        }
        setStage({ name: "done", subject, pairs, newSide, tokens, pick: null });
      } catch (failure) {
        if (mine === run.current) fail(failure);
      }
    },
    [port, random, fail],
  );

  const choose = useCallback(
    (pick: Side | "same") =>
      setStage((current) => (current.name === "done" ? { ...current, pick } : current)),
    [],
  );

  return (
    <View style={styles.outer} testID="skill-compare">
      {!!error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      {(stage.name === "closed" || stage.name === "loading") && (
        <View style={styles.actions}>
          <Button
            size="sm"
            variant="outline"
            onPress={open}
            loading={stage.name === "loading"}
            testID="skill-compare-open"
          >
            {c("compareOpen")}
          </Button>
        </View>
      )}
      {stage.name === "choose" && (
        <Chooser
          subject={stage.subject}
          tasks={stage.tasks}
          port={port}
          run={start}
          close={close}
          fail={fail}
        />
      )}
      {stage.name === "running" && (
        <View style={styles.actions}>
          <Text style={styles.muted} accessibilityLiveRegion="polite">
            {c("compareRunning", { done: stage.done + 1, total: stage.total })}
          </Text>
          <Button size="sm" variant="ghost" onPress={close} testID="skill-compare-stop">
            {c("compareStop")}
          </Button>
        </View>
      )}
      {stage.name === "done" && <Results {...stage} choose={choose} close={close} />}
    </View>
  );
}

function Chooser({
  subject,
  tasks,
  port,
  run,
  close,
  fail,
}: {
  subject: SkillCompareSubject;
  tasks: string[];
  port: SkillComparePort;
  run(subject: SkillCompareSubject, tasks: string[]): void;
  close(): void;
  fail(failure: unknown): void;
}) {
  const c = useCorrectionsText();
  const [picked, setPicked] = useState<string[]>([]);
  const [own, setOwn] = useState("");
  const [estimate, setEstimate] = useState<{ for: string; value: Estimate } | null>(null);
  const toggle = useCallback(
    (task: string) =>
      setPicked((current) =>
        current.includes(task) ? current.filter((row) => row !== task) : [...current, task],
      ),
    [],
  );
  const typed = own.trim();
  const selected = [...picked, ...(typed ? [typed] : [])].slice(0, SKILL_COMPARE_MAX_TASKS);
  const full = selected.length >= SKILL_COMPARE_MAX_TASKS;
  const signature = JSON.stringify(selected);
  // Sizing calls no model, so the cost can be shown as soon as something is picked.
  useEffect(() => {
    const wanted = JSON.parse(signature) as string[];
    if (!wanted.length) return;
    let current = true;
    const size = async () => {
      try {
        // Named one by one: the host refuses fields it does not know.
        const result = await port.request({
          action: "estimate",
          agentId: subject.agentId,
          before: subject.before,
          after: subject.after,
          tasks: wanted,
        });
        if (current && result.type === "estimate") setEstimate({ for: signature, value: result });
      } catch (failure) {
        if (current) fail(failure);
      }
    };
    void size();
    return () => {
      current = false;
    };
  }, [signature, subject, port, fail]);
  const ready = selected.length > 0 && estimate?.for === signature;
  const start = useCallback(
    () => run(subject, JSON.parse(signature) as string[]),
    [run, subject, signature],
  );
  return (
    <View style={styles.root}>
      <Text style={styles.muted}>
        {c(subject.before === null ? "compareIntroNew" : "compareIntro")}
      </Text>
      <Text style={styles.text}>
        {tasks.length ? c("comparePick", { count: SKILL_COMPARE_MAX_TASKS }) : c("compareNoTasks")}
      </Text>
      {tasks.slice(0, 6).map((task) => (
        <TaskChoice
          key={task}
          task={task}
          checked={picked.includes(task)}
          disabled={full && !picked.includes(task)}
          toggle={toggle}
        />
      ))}
      <FormTextInput
        accessibilityLabel={c("compareOwnLabel")}
        placeholder={c("compareOwnLabel")}
        initialValue=""
        onChangeText={setOwn}
        maxLength={SKILL_COMPARE_TASK_MAX}
        testID="skill-compare-own"
      />
      {ready && (
        <Text style={styles.text} testID="skill-compare-cost">
          {c("compareCost", {
            calls: estimate.value.calls,
            model: estimate.value.model,
            tokens: estimate.value.inputTokens.toLocaleString(),
          })}
        </Text>
      )}
      <View style={styles.actions}>
        <Button size="sm" disabled={!ready} onPress={start} testID="skill-compare-run">
          {c("compareRun")}
        </Button>
        <Button size="sm" variant="ghost" onPress={close}>
          {c("compareClose")}
        </Button>
      </View>
    </View>
  );
}

function TaskChoice({
  task,
  checked,
  disabled,
  toggle,
}: {
  task: string;
  checked: boolean;
  disabled: boolean;
  toggle(task: string): void;
}) {
  const press = useCallback(() => toggle(task), [toggle, task]);
  const state = { checked, disabled };
  return (
    <PressHighlight
      accessibilityRole="checkbox"
      accessibilityState={state}
      aria-checked={checked}
      disabled={disabled}
      onPress={press}
      style={[styles.task, checked && styles.taskChecked]}
    >
      <Text style={styles.mark}>{checked ? "☑" : "☐"}</Text>
      <Text style={styles.taskText} numberOfLines={3}>
        {task}
      </Text>
    </PressHighlight>
  );
}

function Results({
  subject,
  pairs,
  newSide,
  tokens,
  pick,
  choose,
  close,
}: Extract<Stage, { name: "done" }> & { choose(pick: Side | "same"): void; close(): void }) {
  const c = useCorrectionsText();
  const compact = useIsCompactFormFactor();
  const chooseA = useCallback(() => choose("a"), [choose]);
  const chooseB = useCallback(() => choose("b"), [choose]);
  const chooseSame = useCallback(() => choose("same"), [choose]);
  const reveal = (side: Side) => {
    if (side === newSide) return c("compareNew");
    return c(subject.before === null ? "compareWithout" : "compareCurrent");
  };
  const title = (side: Side) => c(side === "a" ? "compareVersionA" : "compareVersionB");
  return (
    <View style={styles.root} testID="skill-compare-results">
      {pairs.map((pair) => (
        <View key={pair.task} style={styles.root}>
          <Text selectable style={styles.text}>
            {pair.task}
          </Text>
          <View style={compact ? styles.column : styles.sides}>
            {(["a", "b"] as const).map((side) => (
              <View key={side} style={compact ? styles.answer : styles.answerWide}>
                <View style={styles.actions}>
                  <Text style={styles.muted}>{title(side)}</Text>
                  {pick !== null && (
                    <StatusBadge
                      label={reveal(side)}
                      variant={side === newSide ? "success" : "muted"}
                    />
                  )}
                </View>
                <Text selectable style={styles.text}>
                  {pair[side]}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ))}
      {pick === null ? (
        <>
          <Text style={styles.text}>{c("comparePrompt")}</Text>
          <View style={styles.actions}>
            <Button size="sm" variant="outline" onPress={chooseA} testID="skill-compare-a">
              {c("compareABetter")}
            </Button>
            <Button size="sm" variant="outline" onPress={chooseB} testID="skill-compare-b">
              {c("compareBBetter")}
            </Button>
            <Button size="sm" variant="ghost" onPress={chooseSame}>
              {c("compareSame")}
            </Button>
          </View>
        </>
      ) : (
        <View style={styles.actions}>
          {tokens !== null && (
            <Text style={styles.muted}>
              {c("compareUsed", { tokens: tokens.toLocaleString() })}
            </Text>
          )}
          <Button size="sm" variant="ghost" onPress={close}>
            {c("compareClose")}
          </Button>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[2], alignSelf: "stretch" },
  // The host screen may be a row, where a child would otherwise be as wide as its longest line.
  outer: { gap: theme.spacing[2], width: "100%", minWidth: 0, flexShrink: 1 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  sides: { flexDirection: "row", alignItems: "stretch", gap: theme.spacing[2] },
  column: { gap: theme.spacing[2] },
  answer: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  answerWide: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  task: {
    flexDirection: "row",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
  taskChecked: {
    borderColor: theme.colors.foregroundMuted,
    backgroundColor: theme.colors.surface1,
  },
  mark: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  taskText: { flex: 1, minWidth: 0, color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
