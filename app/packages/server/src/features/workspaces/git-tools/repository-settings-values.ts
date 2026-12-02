import { GitToolsFullRefSchema } from "@getpaseo/protocol/git-tools";

/** Known repository values only. Source scope, complete command success and admission belong to the caller. */
export type RepositorySettingFact<T> =
  | { readonly status: "unset" }
  | { readonly status: "value"; readonly value: T }
  | { readonly status: "unavailable"; readonly reason: "duplicate" | "invalid" };
export type RepositorySettingsNumericBooleans = "git-before-2.50" | "git-2.50-and-later";
export interface RepositorySettingsValues {
  readonly userName: RepositorySettingFact<string>;
  readonly userEmail: RepositorySettingFact<string>;
  readonly autoCrlf: RepositorySettingFact<"true" | "false" | "input">;
  readonly safeCrlf: RepositorySettingFact<"true" | "false" | "warn">;
  readonly defaultBranch: RepositorySettingFact<string>;
}
export const REPOSITORY_SETTINGS_KEY_PATTERN =
  "^(user\\.(name|email)|core\\.(autocrlf|safecrlf)|init\\.defaultbranch)$";
const keys = new Set([
  "user.name",
  "user.email",
  "core.autocrlf",
  "core.safecrlf",
  "init.defaultbranch",
]);
const maxBytes = 65536;
const maxRecords = 256;
const maxValueLength = 1024;
const hasControl = (value: string) => /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value);
function fail(code: string): never {
  throw new Error(`GIT_TOOLS_SETTINGS_${code}`);
}

function records(bytes: Uint8Array, complete: boolean): Map<string, (string | null)[]> {
  if (!complete) fail("INCOMPLETE");
  if (bytes.byteLength > maxBytes) fail("OUTPUT_LIMIT");
  let raw: string;
  try {
    raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    fail("ENCODING");
  }
  const values = new Map<string, (string | null)[]>();
  if (raw === "") return values;
  if (!raw.endsWith("\0")) fail("INVALID_OBSERVATION");
  const rows = raw.slice(0, -1).split("\0");
  if (rows.length > maxRecords) fail("OUTPUT_LIMIT");
  for (const row of rows) {
    const delimiter = row.indexOf("\n");
    const key = delimiter < 0 ? row : row.slice(0, delimiter);
    if (!keys.has(key)) fail("INVALID_OBSERVATION");
    const value = delimiter < 0 ? null : row.slice(delimiter + 1);
    if (value !== null && value.length > maxValueLength) fail("OUTPUT_LIMIT");
    const previous = values.get(key) ?? [];
    previous.push(value);
    values.set(key, previous);
  }
  return values;
}
function setting<T>(
  values: Map<string, (string | null)[]>,
  key: string,
  parse: (value: string | null) => T | undefined,
): RepositorySettingFact<T> {
  const observed = values.get(key);
  if (!observed) return { status: "unset" };
  if (observed.length !== 1) return { status: "unavailable", reason: "duplicate" };
  const parsed = parse(observed[0]);
  return parsed === undefined
    ? { status: "unavailable", reason: "invalid" }
    : { status: "value", value: parsed };
}
function identity(value: string | null): string | undefined {
  return value !== null &&
    value.length > 0 &&
    value.length <= 256 &&
    !!value.trim() &&
    !hasControl(value) &&
    !/[<>]|:\/\/|[^\s:]+:[^\s@]+@/.test(value)
    ? value
    : undefined;
}
function email(value: string | null): string | undefined {
  return value !== null &&
    value.length > 0 &&
    value.length <= 320 &&
    !hasControl(value) &&
    !/[\s<>:/\\]/.test(value)
    ? value
    : undefined;
}
// Git git_parse_int: base-0 signed integer, optional binary unit, signed 32-bit range.
function numericBoolean(
  value: string,
  profile: RepositorySettingsNumericBooleans,
  binaryNumerals: boolean,
): "true" | "false" | undefined {
  const match =
    /^[ \t\r\n\v\f]*([+-]?)(0[xX][0-9a-fA-F]+|0[bB][01]+|0[0-7]*|[1-9][0-9]*)([kKmMgG]?)$/.exec(
      value,
    );
  if (!match || match[0].length !== value.length) return undefined;
  const [, sign, digits, unit] = match;
  if (/^0b/i.test(digits) && !binaryNumerals) return undefined;
  const octal = digits.length > 1 && digits.startsWith("0") && !/^0[xb]/i.test(digits);
  const magnitude = BigInt(octal ? `0o${digits}` : digits);
  const factors: Record<string, bigint> = { "": 1n, k: 1024n, m: 1048576n, g: 1073741824n };
  const scaled = magnitude * factors[unit.toLowerCase()] * (sign === "-" ? -1n : 1n);
  const minimum = profile === "git-before-2.50" ? -2147483647n : -2147483648n;
  if (scaled < minimum || scaled > 2147483647n) return undefined;
  return scaled === 0n ? "false" : "true";
}
function boolean(
  value: string | null,
  profile: RepositorySettingsNumericBooleans,
  binaryNumerals: boolean,
): "true" | "false" | undefined {
  if (value === null) return "true";
  switch (value.toLowerCase()) {
    case "true":
    case "yes":
    case "on":
    case "1":
      return "true";
    case "false":
    case "no":
    case "off":
    case "0":
    case "":
      return "false";
    default:
      return numericBoolean(value, profile, binaryNumerals);
  }
}
function autoCrlf(
  value: string | null,
  profile: RepositorySettingsNumericBooleans,
  binaryNumerals: boolean,
): "true" | "false" | "input" | undefined {
  return value?.toLowerCase() === "input" ? "input" : boolean(value, profile, binaryNumerals);
}
function safeCrlf(
  value: string | null,
  profile: RepositorySettingsNumericBooleans,
  binaryNumerals: boolean,
): "true" | "false" | "warn" | undefined {
  return value?.toLowerCase() === "warn" ? "warn" : boolean(value, profile, binaryNumerals);
}
function defaultBranch(value: string | null): string | undefined {
  return value !== null && GitToolsFullRefSchema.safeParse(`refs/heads/${value}`).success
    ? value
    : undefined;
}

/** Complete fixed `config --no-includes --null --get-regexp` output; never an effective/global lookup. */
export function parseRepositorySettingsValues(
  bytes: Uint8Array,
  complete: boolean,
  numericBooleans: RepositorySettingsNumericBooleans,
  binaryNumerals = false,
): RepositorySettingsValues {
  const values = records(bytes, complete);
  if (numericBooleans !== "git-before-2.50" && numericBooleans !== "git-2.50-and-later")
    fail("NUMERIC_PROFILE");
  return {
    userName: setting(values, "user.name", identity),
    userEmail: setting(values, "user.email", email),
    autoCrlf: setting(values, "core.autocrlf", (value) =>
      autoCrlf(value, numericBooleans, binaryNumerals),
    ),
    safeCrlf: setting(values, "core.safecrlf", (value) =>
      safeCrlf(value, numericBooleans, binaryNumerals),
    ),
    defaultBranch: setting(values, "init.defaultbranch", defaultBranch),
  };
}
