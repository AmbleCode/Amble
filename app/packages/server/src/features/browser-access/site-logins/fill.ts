import type { BrowserToolsBroker } from "../../../server/browser-tools/broker.js";
import { readBackExpectation } from "../password-managers/index.js";
import { canonicalOrigin } from "./origin.js";

// Portions Copyright (c) 2025 Nous Research (MIT) applied
// here, re-expressed for the broker: page-defined `then` cannot answer a verdict, the
// origin is re-checked right before each write, the identifier is read back until it
// is stable and reported (937eac1cc), phones are compared by digits (619e0c81d, 3379a8b8b).
const READ_BACK_ATTEMPTS = 4;

export type FillFailure =
  | "origin_mismatch"
  | "no_login_form"
  | "browser_unavailable"
  | "fill_failed";
/**
 * `identifierFilled` is true only when a single identifier box was filled and read back with the
 * expected content. False means the agent may still see an empty or changed username box.
 */
export type FillOutcome =
  | { ok: true; identifierFilled: boolean }
  | { ok: false; reason: FillFailure };

export interface FillContext {
  agentId: string;
  cwd?: string;
  workspaceId?: string;
  browserId: string;
}

type Broker = Pick<BrowserToolsBroker, "execute">;

// Only plain textboxes: a combobox or search box is never a sign-in field.
const TEXTBOX_LINE = /-\s+textbox\b[^\n]*?\[(?:[^\]\n]*\s)?ref=@?(e\d+)\]/;
const LABEL = /"([^"]*)"/;
const PASSWORD_LABEL = /pass(word|code)|\bpin\b/i;
const USERNAME_LABEL = /e-?mail|user(name)?|login|phone|account|\bid\b/i;

interface Field {
  ref: string;
  label: string;
}

function parseFields(snapshot: string): Field[] {
  const fields: Field[] = [];
  for (const line of snapshot.split("\n")) {
    const match = TEXTBOX_LINE.exec(line);
    if (match) fields.push({ ref: `@${match[1]!}`, label: LABEL.exec(line)?.[1] ?? "" });
  }
  return fields;
}

const CODE_LABEL = /code|otp|one[- ]?time|verif|2fa|two[- ]?factor|authenticat|token|\bpin\b/i;

/**
 * Types a one-time code into the page's own code field on the host. Same origin lock and
 * secrecy rules as `fillLogin`: the code is only an argument to broker commands.
 */
export async function fillCode(options: {
  broker: Broker;
  context: FillContext;
  origin: string;
  code: string;
}): Promise<FillOutcome> {
  const { broker, context, origin } = options;
  const base = {
    agentId: context.agentId,
    ...(context.cwd ? { cwd: context.cwd } : {}),
    ...(context.workspaceId ? { workspaceId: context.workspaceId } : {}),
  };
  const run = (command: Parameters<Broker["execute"]>[0]["command"]) =>
    broker.execute({ ...base, command });
  const payload = await run({ command: "snapshot", args: { browserId: context.browserId } });
  if (!payload.ok || payload.result.command !== "snapshot")
    return { ok: false, reason: "browser_unavailable" };
  if (canonicalOrigin(payload.result.url) !== origin)
    return { ok: false, reason: "origin_mismatch" };
  const fields = parseFields(payload.result.snapshot);
  const field =
    fields.find((entry) => CODE_LABEL.test(entry.label)) ??
    (fields.length === 1 ? fields[0] : undefined);
  if (!field) return { ok: false, reason: "no_login_form" };
  // A password field is never a code field unless the page labels it as one.
  if (!CODE_LABEL.test(field.label)) {
    const verdict = await run({
      command: "evaluate",
      args: {
        browserId: context.browserId,
        ref: field.ref,
        function: "(el) => el instanceof HTMLInputElement && el.type === 'password'",
      },
    });
    if (
      verdict.ok &&
      verdict.result.command === "evaluate" &&
      verdict.result.resultJson.trim() === "true"
    )
      return { ok: false, reason: "no_login_form" };
  }
  const filled = await run({
    command: "fill",
    args: { browserId: context.browserId, ref: field.ref, value: options.code },
  });
  if (!filled.ok) return { ok: false, reason: "fill_failed" };
  await run({
    command: "keypress",
    args: { browserId: context.browserId, ref: field.ref, key: "Enter" },
  });
  return { ok: true, identifierFilled: false };
}

/**
 * Signs in by filling the page's own fields on the host. The secret is only ever an argument to
 * these broker commands; it is never returned, logged or placed in an error. The tab's origin is
 * re-read from a fresh snapshot before every fill.
 */
export async function fillLogin(options: {
  broker: Broker;
  context: FillContext;
  origin: string;
  username: string;
  password: string;
  settle?: () => Promise<void>;
}): Promise<FillOutcome> {
  const { broker, context, origin } = options;
  const base = {
    agentId: context.agentId,
    ...(context.cwd ? { cwd: context.cwd } : {}),
    ...(context.workspaceId ? { workspaceId: context.workspaceId } : {}),
  };
  const run = (command: Parameters<Broker["execute"]>[0]["command"]) =>
    broker.execute({ ...base, command });
  const snapshot = async (): Promise<{ fields: Field[] } | { failure: FillFailure }> => {
    const payload = await run({ command: "snapshot", args: { browserId: context.browserId } });
    if (!payload.ok || payload.result.command !== "snapshot")
      return { failure: "browser_unavailable" };
    if (canonicalOrigin(payload.result.url) !== origin) return { failure: "origin_mismatch" };
    return { fields: parseFields(payload.result.snapshot) };
  };
  const fill = async (ref: string, value: string) =>
    (await run({ command: "fill", args: { browserId: context.browserId, ref, value } })).ok;
  const press = (ref: string) =>
    run({ command: "keypress", args: { browserId: context.browserId, ref, key: "Enter" } });

  // Snapshots omit the input type, so the page itself confirms which field is a password.
  // null means the host could not say; the label is then the only evidence.
  const isPasswordInput = async (ref: string): Promise<boolean | null> => {
    const payload = await run({
      command: "evaluate",
      args: {
        browserId: context.browserId,
        ref,
        function: "(el) => el instanceof HTMLInputElement && el.type === 'password'",
      },
    });
    if (!payload.ok || payload.result.command !== "evaluate") return null;
    // Only a literal boolean is a verdict. A page can define Object.prototype.then or return an
    // object from its own code; anything that is not exactly `true` is not a password field.
    return payload.result.resultJson.trim() === "true";
  };
  // The tab can change between the snapshot and a write (navigation, a person taking over). The
  // origin is re-read right before every write; a secret is never sent to a moved tab.
  const originHolds = async (): Promise<FillFailure | null> => {
    const state = await snapshot();
    return "failure" in state ? state.failure : null;
  };
  const readBackSize = async (ref: string, digitsOnly: boolean): Promise<number | null> => {
    const payload = await run({
      command: "evaluate",
      args: {
        browserId: context.browserId,
        ref,
        function: digitsOnly
          ? "(el) => el instanceof HTMLInputElement ? el.value.replace(/\\D/g, '').length : -1"
          : "(el) => el instanceof HTMLInputElement ? el.value.length : -1",
      },
    });
    if (!payload.ok || payload.result.command !== "evaluate") return null;
    const text = payload.result.resultJson.trim();
    if (!/^\d{1,6}$/.test(text)) return null;
    return Number(text);
  };
  // Reads the identifier back until two reads agree (a site's mask may rewrite it a moment after
  // the write), then compares. The username is read back as a size only, never as text.
  const identifierStuck = async (ref: string, identifier: string): Promise<boolean> => {
    const expected = readBackExpectation(identifier);
    let last: number | null = null;
    for (let attempt = 0; attempt < READ_BACK_ATTEMPTS; attempt += 1) {
      const size = await readBackSize(ref, expected.kind === "phone");
      if (size === null) return false;
      if (size === last) return size === expected.size;
      last = size;
      await options.settle?.();
    }
    return false;
  };
  const findPassword = async (fields: Field[]): Promise<Field | undefined> => {
    const labelled = fields.filter((field) => PASSWORD_LABEL.test(field.label));
    const rest = fields.filter((field) => !labelled.includes(field));
    for (const field of [...labelled, ...rest].slice(0, 5)) {
      const verdict = await isPasswordInput(field.ref);
      if (verdict === true) return field;
      if (verdict === null && labelled.includes(field)) return field;
    }
    return undefined;
  };

  let usernameDone = false;
  let identifierFilled = false;
  // At most two passes: single-page forms use one, "email first" forms use both.
  for (let pass = 0; pass < 2; pass += 1) {
    const state = await snapshot();
    if ("failure" in state) return { ok: false, reason: state.failure };
    const password = await findPassword(state.fields);
    const username = usernameDone
      ? undefined
      : (state.fields.find((field) => field !== password && USERNAME_LABEL.test(field.label)) ??
        state.fields.find((field) => field !== password));
    if (!password && !username) return { ok: false, reason: "no_login_form" };
    if (username) {
      const moved = await originHolds();
      if (moved) return { ok: false, reason: moved };
      if (!(await fill(username.ref, options.username)))
        return { ok: false, reason: "fill_failed" };
      usernameDone = true;
      identifierFilled = await identifierStuck(username.ref, options.username);
    }
    if (password) {
      const moved = await originHolds();
      if (moved) return { ok: false, reason: moved };
      if (!(await fill(password.ref, options.password)))
        return { ok: false, reason: "fill_failed" };
      await press(password.ref);
      return { ok: true, identifierFilled };
    }
    await press(username!.ref);
    await options.settle?.();
  }
  return { ok: false, reason: "no_login_form" };
}
