import type { AgentPermissionResponse } from "../../../agent-sdk-types.js";

export interface ElicitationQuestion {
  header: string;
  question: string;
  options: { label: string }[];
  multiSelect: false;
  allowOther: boolean;
  placeholder?: string;
}
type ElicitationType = "string" | "boolean" | "number" | "integer";
interface Field {
  name: string;
  type: ElicitationType;
  choices?: string[];
  skip?: string;
  minimum?: number;
  maximum?: number;
}
export interface ElicitationForm {
  questions: ElicitationQuestion[];
  fields: Field[];
}
const MAX_FIELDS = 12;
const MAX_TEXT = 4000;
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const keysAllowed = (value: Record<string, unknown>, keys: string[], nullableKeys: string[] = []) =>
  Object.keys(value).every(
    (key) => keys.includes(key) || (nullableKeys.includes(key) && value[key] === null),
  );
const label = (value: unknown, max: number): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= max &&
  !value.split("").some((character) => character.charCodeAt(0) <= 0x1f);

interface ElicitationRoot {
  root: Record<string, unknown>;
  properties: Record<string, unknown>;
  required: string[];
}
interface ElicitationProperty extends Record<string, unknown> {
  type: ElicitationType;
}
const isNumeric = (type: ElicitationType) => type === "number" || type === "integer";
const finiteBound = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e15;
function readElicitationRoot(schema: unknown): ElicitationRoot | null {
  const root = record(schema);
  if (
    !root ||
    root.type !== "object" ||
    !keysAllowed(root, ["type", "properties", "required", "$schema", "additionalProperties"]) ||
    (root.$schema != null && (typeof root.$schema !== "string" || root.$schema.length > 200)) ||
    (root.additionalProperties !== undefined && root.additionalProperties !== false)
  )
    return null;
  const properties = record(root.properties);
  const required = root.required ?? [];
  if (
    !properties ||
    !Array.isArray(required) ||
    required.length > MAX_FIELDS ||
    required.some((name) => typeof name !== "string" || !Object.hasOwn(properties, name))
  )
    return null;
  if (new Set(required).size !== required.length || Object.keys(properties).length > MAX_FIELDS)
    return null;
  return { root, properties, required: required as string[] };
}

function readElicitationProperty(name: string, value: unknown): ElicitationProperty | null {
  const property = record(value);
  if (
    !label(name, 80) ||
    ["__proto__", "prototype", "constructor"].includes(name) ||
    !property ||
    !keysAllowed(
      property,
      ["type", "title", "description", "enum", "default", "minimum", "maximum"],
      ["format", "minLength", "maxLength", "enumNames"],
    ) ||
    (property.title != null && !label(property.title, 160)) ||
    (property.description != null &&
      (typeof property.description !== "string" || property.description.length > 1000)) ||
    !["string", "boolean", "number", "integer"].includes(property.type as string) ||
    ((property.minimum != null || property.maximum != null) &&
      !isNumeric(property.type as ElicitationType)) ||
    (property.minimum != null && !finiteBound(property.minimum)) ||
    (property.maximum != null && !finiteBound(property.maximum)) ||
    (finiteBound(property.minimum) &&
      finiteBound(property.maximum) &&
      property.minimum > property.maximum)
  )
    return null;
  return property as ElicitationProperty;
}

function validElicitationChoices(property: ElicitationProperty, choices: unknown): boolean {
  if (
    choices != null &&
    (property.type !== "string" ||
      !Array.isArray(choices) ||
      choices.length === 0 ||
      choices.length > 24 ||
      choices.some((choice) => !label(choice, 160) || choice.trim() !== choice) ||
      new Set(choices).size !== choices.length)
  )
    return false;
  return true;
}

function validNumber(
  bounds: { type: ElicitationType; minimum?: unknown; maximum?: unknown },
  value: number,
): boolean {
  if (!Number.isFinite(value)) return false;
  if (bounds.type === "integer" && !Number.isSafeInteger(value)) return false;
  if (typeof bounds.minimum === "number" && value < bounds.minimum) return false;
  if (typeof bounds.maximum === "number" && value > bounds.maximum) return false;
  return true;
}

function validElicitationDefault(property: ElicitationProperty, choices: unknown): boolean {
  if (
    property.default != null &&
    (typeof property.default !== (isNumeric(property.type) ? "number" : property.type) ||
      (typeof property.default === "number" && !validNumber(property, property.default)) ||
      (typeof property.default === "string" &&
        (property.default.length > MAX_TEXT ||
          (Array.isArray(choices) && !choices.includes(property.default)))))
  )
    return false;
  return true;
}

function appendElicitationField(
  name: string,
  property: ElicitationProperty,
  choices: unknown,
  required: string[],
  message: string,
  fields: Field[],
  questions: ElicitationQuestion[],
): void {
  let options: string[] = [];
  if (property.type === "boolean") options = ["Yes", "No"];
  else if (Array.isArray(choices)) options = choices as string[];
  let skip: string | undefined;
  if (!required.includes(name)) {
    skip = "Leave unset";
    while (options.includes(skip)) skip = `(${skip})`;
  }
  fields.push({
    name,
    type: property.type,
    ...(Array.isArray(choices) ? { choices: choices as string[] } : {}),
    ...(skip ? { skip } : {}),
    ...(typeof property.minimum === "number" ? { minimum: property.minimum } : {}),
    ...(typeof property.maximum === "number" ? { maximum: property.maximum } : {}),
  });
  questions.push({
    header: name,
    question: [message, property.title ?? name, property.description].filter(Boolean).join("\n\n"),
    options: [...options, ...(skip ? [skip] : [])].map((text) => ({ label: text })),
    multiSelect: false,
    allowOther: property.type !== "boolean" && !Array.isArray(choices),
    ...(property.type === "string" && !Array.isArray(choices)
      ? { placeholder: "Up to 4,000 characters" }
      : {}),
    ...(isNumeric(property.type)
      ? { placeholder: property.type === "integer" ? "A whole number" : "A number" }
      : {}),
  });
}

/** Deliberately limited to flat text, single string enums, booleans and bounded numbers. Never weaken unknown constraints. */
export function compileElicitationForm(schema: unknown, message: string): ElicitationForm | null {
  if (message.length > 2200) return null;
  const input = readElicitationRoot(schema);
  if (!input) return null;
  const { root, properties, required } = input;
  const fields: Field[] = [];
  const questions: ElicitationQuestion[] = [];
  for (const [name, value] of Object.entries(properties)) {
    const property = readElicitationProperty(name, value);
    if (!property) return null;
    const choices = property.enum;
    if (!validElicitationChoices(property, choices)) return null;
    if (!validElicitationDefault(property, choices)) return null;
    // The existing question wire sends only the final text. Optional unrestricted text
    // cannot distinguish a literal skip label from omitting a field; decline rather than drop it.
    if (
      (property.type === "string" || isNumeric(property.type)) &&
      !Array.isArray(choices) &&
      !required.includes(name)
    )
      return null;
    appendElicitationField(name, property, choices, required, message, fields, questions);
  }
  // Measure only after rejecting unknown/nested shapes and bounding every collection
  // and string; an untrusted unsupported schema must not require a deep serialization.
  if (new TextEncoder().encode(JSON.stringify(root)).length > 16384) return null;
  return { fields, questions };
}

/** Read only answers against the captured form; never trust schema or question edits returned by a client. */
export function readElicitationContent(
  form: ElicitationForm,
  response: AgentPermissionResponse,
): Record<string, string | boolean | number> | null {
  if (response.behavior !== "allow") return null;
  if (form.fields.length === 0) return {};
  const answers = record(response.updatedInput?.answers);
  if (
    !answers ||
    Object.keys(answers).some((key) => !form.fields.some((field) => field.name === key))
  )
    return null;
  const content: Record<string, string | boolean | number> = {};
  for (const field of form.fields) {
    const answer = Object.hasOwn(answers, field.name) ? answers[field.name] : undefined;
    if (field.skip && (answer === undefined || answer === field.skip)) continue;
    if (typeof answer !== "string" || answer.length > MAX_TEXT || !answer.trim()) return null;
    if (field.type === "boolean") {
      if (answer !== "Yes" && answer !== "No") return null;
      content[field.name] = answer === "Yes";
    } else if (field.type === "number" || field.type === "integer") {
      const text = answer.trim();
      if (!/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null;
      const parsed = Number(text);
      if (!validNumber(field, parsed)) return null;
      content[field.name] = parsed;
    } else {
      if (field.choices && !field.choices.includes(answer)) return null;
      content[field.name] = answer;
    }
  }
  return content;
}
