/**
 * What a car call may say about one pending request, and which exact words answer it. All of
 * it is decided here, in code; no model reads the request out or interprets the reply.
 *
 * The one-time allow or deny rules are the watch's and the car screen's (`watchApprovalFor`,
 * `features/carplay/jobs.ts`), narrowed further because a spoken command cannot be looked at.
 */
import { classifyCommand } from "../../../../features/safety/dangerous-commands/classify.js";
import {
  dangerousCommandOf,
  shellCommandOf,
} from "../../../../features/safety/dangerous-commands/floor.js";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "../../../agent/agent-sdk-types.js";

/** The longest command, question or answer the car reads out. */
export const VOICE_PROMPT_MAX = 120;
const VOICE_MAX_OPTIONS = 4;

/** Providers whose plain answer to one request never carries a lasting allow or deny. */
const PLAIN_PROVIDERS = new Set(["codex", "claude", "opencode"]);
/** Anything else in a shell tool's input can widen what the command does, unheard. */
const READABLE_INPUT_KEYS = new Set(["command", "cmd", "cwd", "description", "timeout"]);
const SECRET = /password|passwd|token|secret|api[_-]?key|authorization|bearer|sk-|gh[pousr]_/i;
/** A "question" worded like this can be a permission prompt, which voice never answers. */
const GRANT = /\b(allow|approve|accept|permit|authori[sz]e|grant|trust|always|session)\b/i;

export interface VoiceRequest {
  requestId: string;
  /** Changes when anything about the request does, so a replaced request is a new one. */
  fingerprint: string;
  spoken: string;
  deny: AgentPermissionResponse;
  /** The one-time allow, or null when voice may not give it. */
  allow: AgentPermissionResponse | null;
  options: { label: string; response: AgentPermissionResponse }[];
}

export type VoiceAnswer = { kind: "deny" } | { kind: "allow" } | { kind: "option"; index: number };

const DENY_PHRASES = new Set(["deny", "deny it", "amble deny", "amble deny it"]);
const ALLOW_PHRASES = new Set(["amble allow once", "amble approve once"]);
const NUMBERS = ["one", "two", "three", "four"];
const COMMAND_WORDS = /^(deny|deny it|stop|stop speaking|stop talking|hang up|end call|option .*)$/;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** An approval phrase, which a car call never passes on to the agent as a prompt. */
export function isExplicitAnswer(text: string): boolean {
  const phrase = normalize(text);
  return (
    ALLOW_PHRASES.has(phrase) ||
    phrase === "amble deny" ||
    phrase === "amble deny it" ||
    /^amble option (one|two|three|four|[1-4])$/.test(phrase)
  );
}

/** The answer the whole utterance gives, or null. Nothing is matched inside a longer sentence. */
export function matchVoiceAnswer(text: string, request: VoiceRequest): VoiceAnswer | null {
  const phrase = normalize(text);
  if (DENY_PHRASES.has(phrase)) return { kind: "deny" };
  if (ALLOW_PHRASES.has(phrase)) return { kind: "allow" };
  if (!phrase.startsWith("amble ")) return null;
  const said = phrase.slice("amble ".length);
  const numbered = /^option (one|two|three|four|[1-4])$/.exec(said)?.[1];
  if (numbered) {
    const word = NUMBERS.indexOf(numbered);
    const index = word >= 0 ? word : Number(numbered) - 1;
    return index < request.options.length ? { kind: "option", index } : null;
  }
  if (COMMAND_WORDS.test(said)) return null;
  const matches = request.options.flatMap((option, index) =>
    normalize(option.label) === said ? [index] : [],
  );
  return matches.length === 1 ? { kind: "option", index: matches[0]! } : null;
}

/** OpenCode's one-time allow and deny are named; elsewhere a listed action is never guessed. */
function decision(
  request: AgentPermissionRequest,
  behavior: "allow" | "deny",
): AgentPermissionResponse | null {
  if (!PLAIN_PROVIDERS.has(request.provider)) return null;
  const actions = request.actions ?? [];
  if (request.provider === "opencode") {
    const id = behavior === "allow" ? "once" : "reject";
    if (actions.some((action) => action.id === id && action.behavior === behavior))
      return { behavior, selectedActionId: id };
  }
  if (actions.some((action) => action.behavior === behavior)) return null;
  if (behavior === "allow" && actions.length > 0) return null;
  return { behavior };
}

const SYMBOLS: Record<string, string> = {
  "!": "exclamation mark",
  '"': "quote",
  "#": "hash",
  $: "dollar",
  "%": "percent",
  "&": "ampersand",
  "'": "single quote",
  "(": "open parenthesis",
  ")": "close parenthesis",
  "*": "star",
  "+": "plus",
  ",": "comma",
  "-": "dash",
  ".": "dot",
  "/": "slash",
  ":": "colon",
  ";": "semicolon",
  "<": "less than",
  "=": "equals",
  ">": "greater than",
  "?": "question mark",
  "@": "at",
  "[": "open bracket",
  "\\": "backslash",
  "]": "close bracket",
  "^": "caret",
  _: "underscore",
  "`": "backtick",
  "{": "open brace",
  "|": "pipe",
  "}": "close brace",
  "~": "tilde",
};

/** Speech engines skip punctuation and ignore case, so both are said in words. */
export function spokenCommand(command: string): string {
  return command
    .replace(/[^A-Za-z0-9 ]/g, (symbol) => ` ${SYMBOLS[symbol] ?? symbol} `)
    .replace(/[A-Z]+/g, (letters) => ` capital ${letters} `)
    .replace(/\s+/g, " ")
    .trim();
}

/** The command read out whole, or null when it cannot be: long, multi-line, hidden or secret. */
function readableCommand(request: AgentPermissionRequest): string | null {
  const command = shellCommandOf(request);
  if (!command || command.length > VOICE_PROMPT_MAX) return null;
  if (!/^[\x20-\x7e]+$/.test(command) || SECRET.test(command)) return null;
  if (/(allow|approve) once/i.test(command)) return null;
  const input = request.input ?? {};
  if (Object.keys(input).some((key) => !READABLE_INPUT_KEYS.has(key) && key !== "patterns"))
    return null;
  const raw = input.command ?? input.cmd;
  if (raw !== undefined && raw !== command) return null;
  // An OpenCode pattern with a wildcard is not the command that runs.
  if (request.provider === "opencode" && raw === undefined && command.includes("*")) return null;
  return command;
}

function isDangerous(request: AgentPermissionRequest): boolean {
  if (dangerousCommandOf(request)) return true;
  const command = shellCommandOf(request);
  return command !== null && classifyCommand(command).findings.length > 0;
}

function describeTool(
  request: AgentPermissionRequest,
  allowByVoice: boolean,
): Pick<VoiceRequest, "spoken" | "allow"> {
  const command = readableCommand(request);
  const allow =
    allowByVoice && command && !isDangerous(request) && !request.metadata?.workspaceShare
      ? decision(request, "allow")
      : null;
  const title = request.title?.trim() || request.name;
  let what = "for an action that cannot be read out";
  if (command) what = `to run: ${spokenCommand(command)}`;
  else if (!shellCommandOf(request) && title.length <= VOICE_PROMPT_MAX && !SECRET.test(title))
    what = `for: ${title}`;
  return {
    spoken: allow
      ? `Permission needed ${what}. To allow it once, say Amble allow once. To refuse, say Amble deny.`
      : `Permission needed ${what}. By voice you can only refuse: say Amble deny, or check your iPhone.`,
    allow,
  };
}

interface QuestionInput {
  question?: unknown;
  header?: unknown;
  options?: unknown;
  multiSelect?: unknown;
  isSecret?: unknown;
}

function describeQuestion(
  request: AgentPermissionRequest,
): Pick<VoiceRequest, "spoken" | "options"> | null {
  const questions = request.input?.questions;
  if (!Array.isArray(questions) || questions.length !== 1) return null;
  const only = questions[0] as QuestionInput | null;
  if (!only || only.multiSelect === true || only.isSecret === true) return null;
  const { question, header, options } = only;
  if (typeof question !== "string" || typeof header !== "string" || !Array.isArray(options))
    return null;
  const labels = options.map((option) => (option as { label?: unknown } | null)?.label);
  if (labels.length === 0 || labels.length > VOICE_MAX_OPTIONS) return null;
  if (!labels.every((label): label is string => typeof label === "string" && !!label.trim()))
    return null;
  const read = [question, ...labels];
  if (read.some((text) => text.length > VOICE_PROMPT_MAX || GRANT.test(text))) return null;
  const allow = request.metadata?.workspaceShare ? null : decision(request, "allow");
  const choices = allow
    ? labels.map((label) => ({
        label,
        response: {
          behavior: "allow" as const,
          updatedInput: { ...request.input, answers: { [header]: label, [question]: label } },
        },
      }))
    : [];
  const listed = labels.map((label, index) => `Option ${NUMBERS[index]}: ${label}.`).join(" ");
  return {
    spoken: choices.length
      ? `A question. ${question} ${listed} To answer, say Amble and the option. To dismiss it, say Amble deny.`
      : `A question. ${question} Answer it on your iPhone, or say Amble deny.`,
    options: choices,
  };
}

/**
 * The request a car call may answer, or null. Exactly one request must be pending; plans, mode
 * changes and providers whose answers may be lasting stay on the screen.
 */
export function describeVoiceRequest(
  requests: readonly AgentPermissionRequest[],
  { allowByVoice }: { allowByVoice: boolean },
): VoiceRequest | null {
  if (requests.length !== 1) return null;
  const request = requests[0]!;
  const deny = decision(request, "deny");
  if (!deny) return null;
  let described: Pick<VoiceRequest, "spoken"> & Partial<Pick<VoiceRequest, "allow" | "options">>;
  if (request.kind === "tool") described = describeTool(request, allowByVoice);
  else if (request.kind === "question") {
    const question = describeQuestion(request);
    if (!question) return null;
    described = question;
  } else return null;
  return {
    requestId: request.id,
    fingerprint: JSON.stringify([request.id, request.kind, request.name, request.input ?? null]),
    deny,
    allow: null,
    options: [],
    ...described,
  };
}
