// A Bot's question and form (ADR-0347). Portions Copyright (c) 2026 CopilotKit. MIT License; see
// legal/third-party-notices.txt. Modified by Amble: nothing is suspended. The
// person's pick or answers are sent as their own message, and approvals are never asked here.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import {
  GENERATIVE_FORM_ANSWER_MAX,
  type ChoicesArgs,
  type FormArgs,
  type GenerativeFormField,
} from "@getpaseo/protocol/bot-generative-results";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { CardFrame, styles, useGenerativeText } from "./frame";
import type { FormDrafts } from "./drafts";
import {
  choiceAnswer,
  formAnswer,
  formProblems,
  readChoiceAnswer,
  readFormAnswer,
  type FormProblem,
} from "./model";

export interface AnswerPort {
  /** False in a read-only or hidden transcript: the question is shown, not answered. */
  interactive: boolean;
  /** The person already wrote something after this call, here or on another device. */
  replied: boolean;
  /** The message that answered this question, once one has, here or on another device. */
  answer?: string | null;
  /** Where a form keeps what is typed until it is sent. */
  drafts?: FormDrafts;
  send(message: string): Promise<void>;
}

type SendState = "idle" | "sending" | "sent" | "failed";

/** One answer per card: a second press while sending does nothing, and a failure keeps the input. */
function useAnswer(port: AnswerPort) {
  const [state, setState] = useState<SendState>("idle");
  // Shown until the message comes back in the conversation.
  const [sentText, setSentText] = useState<string | null>(null);
  const busy = useRef(false);
  const { send } = port;
  const answer = useCallback(
    async (message: string) => {
      if (busy.current) return;
      busy.current = true;
      setState("sending");
      try {
        await send(message);
        setSentText(message);
        setState("sent");
      } catch {
        busy.current = false;
        setState("failed");
      }
    },
    [send],
  );
  const open = port.interactive && !port.replied && state !== "sent";
  return { state, answer, open, answered: port.answer ?? sentText };
}

function AnswerNote({ port, state }: { port: AnswerPort; state: SendState }) {
  const tx = useGenerativeText();
  if (state === "failed" && !port.replied)
    return (
      <Text accessibilityRole="alert" style={styles.error}>
        {tx("sendFailed")}
      </Text>
    );
  let note: string | null = null;
  if (state === "sent") note = tx("sent");
  else if (port.replied) note = tx("answered");
  else if (!port.interactive) note = tx("readOnly");
  return note ? (
    <Text style={styles.hint} testID="bot-generative-answer-note">
      {note}
    </Text>
  ) : null;
}

function Option({
  label,
  description,
  selected,
  disabled,
  onPick,
  testID,
}: {
  label: string;
  description?: string;
  selected: boolean;
  disabled: boolean;
  onPick(label: string): void;
  testID: string;
}) {
  const press = useCallback(() => onPick(label), [label, onPick]);
  return (
    <View style={styles.stack}>
      <Button
        size="sm"
        variant={selected ? "default" : "outline"}
        disabled={disabled}
        onPress={press}
        testID={testID}
      >
        {selected ? `✓ ${label}` : label}
      </Button>
      {description ? <Text style={styles.hint}>{description}</Text> : null}
    </View>
  );
}

export function ChoicesCard({ value, port }: { value: ChoicesArgs; port: AnswerPort }) {
  const tx = useGenerativeText();
  const { state, answer, open, answered } = useAnswer(port);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherText, setOtherText] = useState("");
  const multiple = value.multiple === true;
  const pick = useCallback(
    (label: string) => {
      if (!multiple) return void answer(choiceAnswer(value, label));
      setSelected((current) => {
        const next = new Set(current);
        if (!next.delete(label)) next.add(label);
        return next;
      });
    },
    [answer, multiple, value],
  );
  const toggleOther = useCallback(() => setOtherOpen((current) => !current), []);
  const typed = otherOpen ? otherText.trim() : "";
  const submit = useCallback(() => {
    if (!multiple) return void (typed && answer(choiceAnswer(value, typed)));
    const picks = value.options
      .map((option) => option.label)
      .filter((label) => selected.has(label));
    if (typed && !picks.includes(typed)) picks.push(typed);
    if (picks.length) void answer(choiceAnswer(value, picks));
  }, [answer, multiple, selected, typed, value]);
  const sent = useMemo(
    () => (answered ? readChoiceAnswer(value, answered) : null),
    [answered, value],
  );
  const disabled = !open || state === "sending";
  const unlisted = sent?.filter((label) => !value.options.some((o) => o.label === label));
  return (
    <CardFrame title={value.title} testID="bot-generative-choices">
      {value.summary ? (
        <Text selectable style={styles.text}>
          {value.summary}
        </Text>
      ) : null}
      <View style={styles.list}>
        {value.options.map((option, index) => (
          <Option
            key={option.label}
            label={option.label}
            description={option.description}
            selected={sent ? sent.includes(option.label) : selected.has(option.label)}
            disabled={disabled}
            onPick={pick}
            testID={`bot-generative-choice-${index}`}
          />
        ))}
        {unlisted?.length ? (
          <Text selectable style={styles.text}>
            {`✓ ${unlisted.join(", ")}`}
          </Text>
        ) : null}
        {value.other && open ? (
          <View style={styles.stack}>
            <Button
              size="sm"
              variant={otherOpen ? "default" : "outline"}
              disabled={disabled}
              onPress={toggleOther}
              testID="bot-generative-choice-other"
            >
              {tx("other")}
            </Button>
            {otherOpen ? (
              <FormTextInput
                size="sm"
                initialValue={otherText}
                onChangeText={setOtherText}
                editable={!disabled}
                maxLength={GENERATIVE_FORM_ANSWER_MAX}
                accessibilityLabel={tx("other")}
                testID="bot-generative-choice-other-input"
              />
            ) : null}
          </View>
        ) : null}
      </View>
      {open && (multiple || otherOpen) ? (
        <View style={styles.row}>
          <Button
            size="sm"
            disabled={disabled || (!typed && !(multiple && selected.size))}
            onPress={submit}
            testID="bot-generative-choice-send"
          >
            {tx("submit")}
          </Button>
        </View>
      ) : null}
      <AnswerNote port={port} state={state} />
    </CardFrame>
  );
}

function FormEntry({
  field,
  value,
  problem,
  disabled,
  onChange,
}: {
  field: GenerativeFormField;
  value: string;
  problem: FormProblem | undefined;
  disabled: boolean;
  onChange(id: string, value: string): void;
}) {
  const tx = useGenerativeText();
  const change = useCallback((next: string) => onChange(field.id, next), [field.id, onChange]);
  const options = useMemo<SelectFieldOption<string>[]>(
    () => (field.options ?? []).map((entry) => ({ id: entry, value: entry, label: entry })),
    [field.options],
  );
  const display = useMemo(() => (value ? { label: value } : null), [value]);
  const label = field.required ? field.label : `${field.label} (${tx("optional")})`;
  const error = problem ? tx(problem, { min: field.min, max: field.max }) : null;
  if (field.type === "select")
    return (
      <SelectField
        label={label}
        size="sm"
        value={value || null}
        selectedDisplay={display}
        options={options}
        onChange={change}
        placeholder={tx("select")}
        emptyText={tx("select")}
        hint={field.help}
        error={error}
        disabled={disabled}
        testID={`bot-generative-field-${field.id}`}
      />
    );
  return (
    <Field label={label} hint={field.help} error={error}>
      <FormTextInput
        size="sm"
        initialValue={value}
        onChangeText={change}
        editable={!disabled}
        invalid={Boolean(problem)}
        multiline={field.type === "textarea"}
        keyboardType={keyboardFor(field.type)}
        autoCapitalize={field.type === "email" ? "none" : "sentences"}
        accessibilityLabel={field.label}
        testID={`bot-generative-field-${field.id}`}
      />
    </Field>
  );
}

function keyboardFor(type: GenerativeFormField["type"]) {
  if (type === "email") return "email-address";
  if (type === "number") return "numbers-and-punctuation";
  return "default";
}

/**
 * A form's typed values, restored from its draft when the card comes back, the app reloads or the
 * person returns from another device. `generation` changes when restored values replace what is on
 * screen, because the text inputs read their value only when they mount.
 */
function useFormValues(drafts: FormDrafts | undefined, open: boolean, finished: boolean) {
  const [values, setValues] = useState<ReadonlyMap<string, string>>(
    () => new Map(Object.entries(drafts?.peek() ?? {})),
  );
  const [generation, setGeneration] = useState(0);
  const current = useRef(values);
  const editedAt = useRef(0);
  useEffect(() => {
    if (!drafts || !open) return undefined;
    let live = true;
    const restore = async () => {
      const found = await drafts.load();
      if (!live || !found || found.at <= editedAt.current) return;
      const next = new Map(Object.entries(found.values));
      const same =
        next.size === current.current.size &&
        [...next].every(([id, text]) => current.current.get(id) === text);
      if (same) return;
      editedAt.current = found.at;
      current.current = next;
      setValues(next);
      setGeneration((count) => count + 1);
    };
    void restore();
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") void restore();
      else drafts.flush();
    });
    return () => {
      live = false;
      subscription.remove();
      drafts.flush();
    };
  }, [drafts, open]);
  useEffect(() => {
    if (finished) drafts?.save(null);
  }, [drafts, finished]);
  const set = useCallback(
    (id: string, text: string) => {
      const next = new Map(current.current).set(id, text);
      current.current = next;
      editedAt.current = Date.now();
      setValues(next);
      drafts?.save(Object.fromEntries(next));
    },
    [drafts],
  );
  return { values, generation, set };
}

export function FormCard({ value, port }: { value: FormArgs; port: AnswerPort }) {
  const tx = useGenerativeText();
  const { state, answer, open, answered } = useAnswer(port);
  const { values, generation, set } = useFormValues(
    port.drafts,
    open,
    port.replied || state === "sent",
  );
  const [problems, setProblems] = useState<ReadonlyMap<string, FormProblem>>(() => new Map());
  const change = useCallback(
    (id: string, next: string) => {
      set(id, next);
      setProblems((current) => {
        if (!current.has(id)) return current;
        const rest = new Map(current);
        rest.delete(id);
        return rest;
      });
    },
    [set],
  );
  const submit = useCallback(() => {
    const found = formProblems(value, values);
    setProblems(found);
    if (!found.size) void answer(formAnswer(value, values));
  }, [answer, value, values]);
  const sent = useMemo(
    () => (answered ? readFormAnswer(value, answered) : null),
    [answered, value],
  );
  const disabled = !open || state === "sending";
  return (
    <CardFrame title={value.title} testID="bot-generative-form">
      {value.description ? (
        <Text selectable style={styles.text}>
          {value.description}
        </Text>
      ) : null}
      {sent ? (
        <View style={styles.list} testID="bot-generative-form-answers">
          {value.fields.map((field) =>
            sent.has(field.id) ? (
              <View key={field.id}>
                <Text style={styles.hint}>{field.label}</Text>
                <Text selectable style={styles.text}>
                  {sent.get(field.id)}
                </Text>
              </View>
            ) : null,
          )}
        </View>
      ) : (
        <>
          {value.fields.map((field) => (
            <FormEntry
              key={`${field.id}:${generation}`}
              field={field}
              value={values.get(field.id) ?? ""}
              problem={problems.get(field.id)}
              disabled={disabled}
              onChange={change}
            />
          ))}
          <View style={styles.row}>
            <Button size="sm" disabled={disabled} onPress={submit} testID="bot-generative-submit">
              {value.submitLabel ?? tx("submit")}
            </Button>
          </View>
        </>
      )}
      <AnswerNote port={port} state={state} />
    </CardFrame>
  );
}
