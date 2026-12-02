// A Bot's question and form (ADR-0347). Portions Copyright (c) 2026 CopilotKit. MIT License; see
// legal/third-party-notices.txt. Modified by Amble: nothing is suspended. The
// person's pick or answers are sent as their own message, and approvals are never asked here.
import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import type {
  ChoicesArgs,
  FormArgs,
  GenerativeFormField,
} from "@getpaseo/protocol/song-generative-results";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { CardFrame, styles, useGenerativeText } from "./frame";
import { choiceAnswer, formAnswer, formProblems, type FormProblem } from "./model";

export interface AnswerPort {
  /** False in a read-only or hidden transcript: the question is shown, not answered. */
  interactive: boolean;
  /** The person already wrote something after this call, here or on another device. */
  replied: boolean;
  send(message: string): Promise<void>;
}

type SendState = "idle" | "sending" | "sent" | "failed";

/** One answer per card: a second press while sending does nothing, and a failure keeps the input. */
function useAnswer(port: AnswerPort) {
  const [state, setState] = useState<SendState>("idle");
  const busy = useRef(false);
  const { send } = port;
  const answer = useCallback(
    async (message: string) => {
      if (busy.current) return;
      busy.current = true;
      setState("sending");
      try {
        await send(message);
        setState("sent");
      } catch {
        busy.current = false;
        setState("failed");
      }
    },
    [send],
  );
  const open = port.interactive && !port.replied && state !== "sent";
  return { state, answer, open };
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
  disabled,
  onPick,
  testID,
}: {
  label: string;
  description?: string;
  disabled: boolean;
  onPick(label: string): void;
  testID: string;
}) {
  const press = useCallback(() => onPick(label), [label, onPick]);
  return (
    <View style={styles.stack}>
      <Button size="sm" variant="outline" disabled={disabled} onPress={press} testID={testID}>
        {label}
      </Button>
      {description ? <Text style={styles.hint}>{description}</Text> : null}
    </View>
  );
}

export function ChoicesCard({ value, port }: { value: ChoicesArgs; port: AnswerPort }) {
  const { state, answer, open } = useAnswer(port);
  const pick = useCallback(
    (label: string) => void answer(choiceAnswer(value, label)),
    [answer, value],
  );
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
            disabled={!open || state === "sending"}
            onPick={pick}
            testID={`bot-generative-choice-${index}`}
          />
        ))}
      </View>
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

export function FormCard({ value, port }: { value: FormArgs; port: AnswerPort }) {
  const tx = useGenerativeText();
  const { state, answer, open } = useAnswer(port);
  const [values, setValues] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [problems, setProblems] = useState<ReadonlyMap<string, FormProblem>>(() => new Map());
  const change = useCallback((id: string, next: string) => {
    setValues((current) => new Map(current).set(id, next));
    setProblems((current) => {
      if (!current.has(id)) return current;
      const rest = new Map(current);
      rest.delete(id);
      return rest;
    });
  }, []);
  const submit = useCallback(() => {
    const found = formProblems(value, values);
    setProblems(found);
    if (!found.size) void answer(formAnswer(value, values));
  }, [answer, value, values]);
  const disabled = !open || state === "sending";
  return (
    <CardFrame title={value.title} testID="bot-generative-form">
      {value.description ? (
        <Text selectable style={styles.text}>
          {value.description}
        </Text>
      ) : null}
      {value.fields.map((field) => (
        <FormEntry
          key={field.id}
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
      <AnswerNote port={port} state={state} />
    </CardFrame>
  );
}
